package expo.modules.fossplatform

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.location.Address
import android.location.Geocoder
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.util.Log
import expo.modules.interfaces.permissions.Permissions
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record
import expo.modules.kotlin.types.OptimizedRecord
import java.util.Locale
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.TimeUnit
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException
import kotlin.coroutines.suspendCoroutine
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.TimeoutCancellationException
import kotlinx.coroutines.runInterruptible
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withTimeout

/** Location from Android's LocationManager and Geocoder alone. */
class ExpoPlatformLocationModule : Module() {
  private lateinit var context: Context
  private lateinit var locationManager: LocationManager
  private val mainHandler = Handler(Looper.getMainLooper())
  private val watchListeners = ConcurrentHashMap<Int, LocationListener>()
  // One entry per one-shot request, so teardown settles deadline and promise.
  private val currentRequests = ConcurrentHashMap<LocationListener, Pair<Runnable, Promise>>()

  override fun definition() = ModuleDefinition {
    Name(MODULE_NAME)
    Events(LOCATION_EVENT, LOCATION_ERROR_EVENT)

    OnCreate {
      context = appContext.reactContext ?: throw Exceptions.ReactContextLost()
      locationManager = context.getSystemService(Context.LOCATION_SERVICE) as? LocationManager
        ?: throw CodedException(ERROR_UNAVAILABLE, "This device has no location service", null)
    }

    AsyncFunction("getForegroundPermissionsAsync") Coroutine { ->
      getForegroundPermissions()
    }

    AsyncFunction("requestForegroundPermissionsAsync") Coroutine { ->
      val permissions = permissionsManager()
      requestPermissions(
        permissions,
        Manifest.permission.ACCESS_FINE_LOCATION,
        Manifest.permission.ACCESS_COARSE_LOCATION,
      )
      getForegroundPermissions()
    }

    AsyncFunction<Boolean>("hasServicesEnabledAsync") {
      hasLocationServicesEnabled()
    }

    AsyncFunction("getCurrentPositionAsync") { options: PlatformLocationOptions, promise: Promise ->
      getCurrentPosition(options, promise)
    }

    AsyncFunction("getLastKnownPositionAsync") { promise: Promise ->
      promise.resolve(lastKnownLocation()?.toResponse())
    }

    AsyncFunction("startWatchingAsync") { watchId: Int, options: PlatformLocationOptions, promise: Promise ->
      startWatching(watchId, options, promise)
    }

    AsyncFunction("stopWatchingAsync") { watchId: Int ->
      watchListeners.remove(watchId)?.let(::removeUpdates)
    }

    AsyncFunction("reverseGeocodeAsync") Coroutine { input: ReverseGeocodeInput ->
      reverseGeocode(input)
    }

    OnDestroy {
      removeAllListeners()
    }
  }

  private suspend fun getForegroundPermissions(): Map<String, Any?> {
    val permissions = permissionsManager()
    val coarse = getPermissions(permissions, Manifest.permission.ACCESS_COARSE_LOCATION)
    val fine = getPermissions(permissions, Manifest.permission.ACCESS_FINE_LOCATION)
    val coarseGranted = coarse.getBoolean("granted")
    val fineGranted = fine.getBoolean("granted")

    return mapOf(
      "status" to (coarse.getString("status") ?: "undetermined"),
      "granted" to coarseGranted,
      "canAskAgain" to coarse.getBoolean("canAskAgain"),
      "expires" to (coarse.getString("expires") ?: "never"),
      "android" to mapOf(
        "accuracy" to when {
          fineGranted -> "fine"
          coarseGranted -> "coarse"
          else -> "none"
        },
      ),
    )
  }

  private fun getCurrentPosition(options: PlatformLocationOptions, promise: Promise) {
    if (!hasForegroundPermission()) {
      promise.reject(ERROR_UNAUTHORIZED, "Not authorized to use location services", null)
      return
    }
    if (!hasLocationServicesEnabled()) {
      promise.reject(ERROR_SERVICES_DISABLED, "Location services are disabled", null)
      return
    }
    // Every provider is asked: a phone with no network provider still has GPS.
    val providers = usableProviders()
    if (providers.isEmpty()) {
      promise.reject(ERROR_UNAVAILABLE, "No location provider is enabled ${providerReport()}", null)
      return
    }

    // Listener and deadline share the main looper, so locals need no lock.
    val startedAt = SystemClock.elapsedRealtime()
    var fixesSeen = 0
    var staleFixesDropped = 0

    lateinit var listener: LocationListener
    listener = object : PlatformLocationListener() {
      override fun onLocationChanged(location: Location) {
        fixesSeen += 1
        // A cached fix can arrive first and may name an old city.
        if (!location.isFreshForCurrentRequest()) {
          staleFixesDropped += 1
          return
        }
        finishCurrentRequest(listener) {
          promise.resolve(location.toResponse())
        }
      }
    }

    val timeout = Runnable {
      finishCurrentRequest(listener) {
        // The JS logger records this message; logcat is not in a shared report.
        val diagnostics = "(providers=${providers.joinToString("+")} fixes=$fixesSeen " +
          "stale=$staleFixesDropped elapsed=${SystemClock.elapsedRealtime() - startedAt}ms)"
        promise.reject(ERROR_TIMEOUT, "Location request timed out $diagnostics", null)
      }
    }
    currentRequests[listener] = timeout to promise
    mainHandler.postDelayed(timeout, CURRENT_LOCATION_TIMEOUT_MS)

    val started = requestUpdates(providers, MIN_LOCATION_INTERVAL_MS, 0f, listener)
    if (started.isEmpty()) {
      finishCurrentRequest(listener) {
        promise.reject(ERROR_REQUEST_FAILED, "No location provider accepted the request ${providerReport()}", null)
      }
    } else if (!currentRequests.containsKey(listener)) {
      // A fix that settled the request mid-loop left later providers registered.
      removeUpdates(listener)
    }
  }

  private fun startWatching(watchId: Int, options: PlatformLocationOptions, promise: Promise) {
    if (!hasForegroundPermission()) {
      promise.reject(ERROR_UNAUTHORIZED, "Not authorized to use location services", null)
      return
    }
    if (!hasLocationServicesEnabled()) {
      promise.reject(ERROR_SERVICES_DISABLED, "Location services are disabled", null)
      return
    }
    val providers = watchProviders(options)
    if (providers.isEmpty()) {
      promise.reject(ERROR_UNAVAILABLE, "No location provider is enabled ${providerReport()}", null)
      return
    }

    val listener = object : PlatformLocationListener() {
      override fun onLocationChanged(location: Location) {
        sendEvent(
          LOCATION_EVENT,
          mapOf("watchId" to watchId, "location" to location.toResponse()),
        )
      }
    }
    if (watchListeners.putIfAbsent(watchId, listener) != null) {
      promise.reject(ERROR_DUPLICATE_WATCH, "Location watch $watchId is already active", null)
      return
    }

    val started = requestUpdates(providers, options.intervalMs(), options.distanceMeters(), listener)
    if (started.isEmpty()) {
      watchListeners.remove(watchId, listener)
      promise.reject(ERROR_REQUEST_FAILED, "No location provider accepted the watch ${providerReport()}", null)
      return
    }
    // A stop or teardown during the loop left this listener registered.
    if (watchListeners[watchId] !== listener) removeUpdates(listener)
    promise.resolve(null)
  }

  /** Registers `listener` with each provider; returns those that accepted. */
  private fun requestUpdates(
    providers: List<String>,
    intervalMs: Long,
    distanceMeters: Float,
    listener: LocationListener,
  ): List<String> = providers.filter { provider ->
    try {
      locationManager.requestLocationUpdates(
        provider,
        intervalMs,
        distanceMeters,
        listener,
        Looper.getMainLooper(),
      )
      true
    } catch (error: SecurityException) {
      // GPS refuses an app that holds only the approximate permission.
      Log.w(TAG, "Provider $provider refused the request", error)
      false
    } catch (error: IllegalArgumentException) {
      Log.w(TAG, "Provider $provider is missing", error)
      false
    }
  }

  // Removing the entry is the settle-once gate for the promise.
  private fun finishCurrentRequest(listener: LocationListener, completion: () -> Unit) {
    val (timeout, _) = currentRequests.remove(listener) ?: return
    mainHandler.removeCallbacks(timeout)
    removeUpdates(listener)
    completion()
  }

  private fun removeUpdates(listener: LocationListener) {
    try {
      locationManager.removeUpdates(listener)
    } catch (error: Exception) {
      Log.w(TAG, "Failed to remove a location listener", error)
    }
  }

  private fun removeAllListeners() {
    // A torn-down module delivers no fix, so pending requests reject here.
    currentRequests.forEach { (listener, entry) ->
      val (_, promise) = entry
      finishCurrentRequest(listener) {
        promise.reject(ERROR_REQUEST_FAILED, "Location request was cancelled: the module was destroyed", null)
      }
    }
    watchListeners.values.forEach(::removeUpdates)
    watchListeners.clear()
  }

  /** The newest cached fix of any provider; a failed read counts as none. */
  private fun lastKnownLocation(): Location? {
    if (!hasForegroundPermission()) return null
    return try {
      locationManager.getProviders(true)
        .mapNotNull { provider ->
          try {
            locationManager.getLastKnownLocation(provider)
          } catch (error: SecurityException) {
            null
          }
        }
        .maxByOrNull { it.elapsedRealtimeNanos }
    } catch (error: Exception) {
      Log.w(TAG, "Last known location failed", error)
      null
    }
  }

  /** Enabled providers that produce their own fixes, best first. */
  private fun usableProviders(): List<String> {
    val candidates = buildList {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) add(LocationManager.FUSED_PROVIDER)
      add(LocationManager.NETWORK_PROVIDER)
      add(LocationManager.GPS_PROVIDER)
    }
    return candidates.filter { provider ->
      try {
        locationManager.allProviders.contains(provider) && locationManager.isProviderEnabled(provider)
      } catch (error: Exception) {
        false
      }
    }
  }

  // Below high accuracy a watch skips GPS, unless GPS is all there is.
  private fun watchProviders(options: PlatformLocationOptions): List<String> {
    val usable = usableProviders()
    if (options.accuracy >= ACCURACY_HIGH) return usable
    val withoutGps = usable - LocationManager.GPS_PROVIDER
    return withoutGps.ifEmpty { usable }
  }

  private fun providerReport(): String = try {
    "(all=${locationManager.allProviders.joinToString("+")} " +
      "enabled=${locationManager.getProviders(true).joinToString("+")})"
  } catch (error: Exception) {
    "(providers unreadable)"
  }

  private fun hasForegroundPermission(): Boolean {
    return context.checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED ||
      context.checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED
  }

  private fun hasLocationServicesEnabled(): Boolean {
    return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
      locationManager.isLocationEnabled
    } else {
      locationManager.isProviderEnabled(LocationManager.GPS_PROVIDER) ||
        locationManager.isProviderEnabled(LocationManager.NETWORK_PROVIDER)
    }
  }

  private fun PlatformLocationOptions.intervalMs(): Long {
    val requested = timeInterval ?: if (accuracy >= ACCURACY_HIGH) 2_000L else 5_000L
    return requested.coerceAtLeast(MIN_LOCATION_INTERVAL_MS)
  }

  private fun PlatformLocationOptions.distanceMeters(): Float =
    (distanceInterval ?: 0.0).coerceAtLeast(0.0).toFloat()

  private fun Location.toResponse(): Map<String, Any?> {
    val altitudeAccuracy = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && hasVerticalAccuracy()) {
      verticalAccuracyMeters.toDouble()
    } else {
      null
    }
    @Suppress("DEPRECATION")
    val mocked = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) isMock else isFromMockProvider

    return mapOf(
      "coords" to mapOf(
        "latitude" to latitude,
        "longitude" to longitude,
        "altitude" to if (hasAltitude()) altitude else null,
        "accuracy" to if (hasAccuracy()) accuracy.toDouble() else null,
        "altitudeAccuracy" to altitudeAccuracy,
        "heading" to if (hasBearing()) bearing.toDouble() else null,
        "speed" to if (hasSpeed()) speed.toDouble() else null,
      ),
      "timestamp" to time.toDouble(),
      "mocked" to mocked,
    )
  }

  private fun Location.isFreshForCurrentRequest(): Boolean {
    val ageMillis = if (elapsedRealtimeNanos > 0L) {
      TimeUnit.NANOSECONDS.toMillis(
        (SystemClock.elapsedRealtimeNanos() - elapsedRealtimeNanos).coerceAtLeast(0L),
      )
    } else {
      (System.currentTimeMillis() - time).coerceAtLeast(0L)
    }
    return ageMillis <= MAX_CURRENT_FIX_AGE_MS
  }

  private suspend fun reverseGeocode(input: ReverseGeocodeInput): List<Map<String, Any?>> {
    // False on a phone with no geocoder backend.
    if (!Geocoder.isPresent()) {
      throw CodedException(ERROR_GEOCODER_UNAVAILABLE, "No Android geocoder is available on this device", null)
    }
    val geocoder = Geocoder(context, Locale.getDefault())
    val addresses = try {
      withTimeout(GEOCODER_TIMEOUT_MS) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
          reverseGeocodeApi33(geocoder, input)
        } else {
          runInterruptible(Dispatchers.IO) {
            @Suppress("DEPRECATION")
            geocoder.getFromLocation(input.latitude, input.longitude, 1).orEmpty()
          }
        }
      }
    } catch (error: TimeoutCancellationException) {
      throw CodedException(ERROR_GEOCODER_TIMEOUT, "Reverse geocoding timed out", error)
    } catch (error: CodedException) {
      throw error
    } catch (error: Exception) {
      throw CodedException(ERROR_GEOCODER_FAILED, "Reverse geocoding failed: ${error.message}", error)
    }
    return addresses.map { address -> address.toResponse() }
  }

  private suspend fun reverseGeocodeApi33(
    geocoder: Geocoder,
    input: ReverseGeocodeInput,
  ): List<Address> = suspendCancellableCoroutine { continuation ->
    geocoder.getFromLocation(
      input.latitude,
      input.longitude,
      1,
      object : Geocoder.GeocodeListener {
        override fun onGeocode(addresses: MutableList<Address>) {
          if (continuation.isActive) continuation.resume(addresses)
        }

        override fun onError(errorMessage: String?) {
          if (continuation.isActive) {
            continuation.resumeWithException(
              CodedException(ERROR_GEOCODER_FAILED, errorMessage ?: "Reverse geocoding failed", null),
            )
          }
        }
      },
    )
  }

  private fun Address.toResponse(): Map<String, Any?> {
    val formattedAddress = if (maxAddressLineIndex < 0) {
      null
    } else {
      (0..maxAddressLineIndex).mapNotNull(::getAddressLine).joinToString(", ").ifEmpty { null }
    }
    return mapOf(
      "city" to locality,
      "district" to subLocality,
      "streetNumber" to subThoroughfare,
      "street" to thoroughfare,
      "region" to adminArea,
      "subregion" to subAdminArea,
      "country" to countryName,
      "postalCode" to postalCode,
      "name" to featureName,
      "isoCountryCode" to countryCode,
      "timezone" to null,
      "formattedAddress" to formattedAddress,
    )
  }

  private fun permissionsManager(): Permissions = appContext.permissions
    ?: throw CodedException(ERROR_PERMISSIONS_UNAVAILABLE, "Expo permissions module is unavailable", null)

  private suspend fun getPermissions(
    permissions: Permissions,
    vararg permissionNames: String,
  ): Bundle = permissionsRequest(false, permissions, *permissionNames)

  private suspend fun requestPermissions(
    permissions: Permissions,
    vararg permissionNames: String,
  ): Bundle = permissionsRequest(true, permissions, *permissionNames)

  private suspend fun permissionsRequest(
    shouldAsk: Boolean,
    permissions: Permissions,
    vararg permissionNames: String,
  ): Bundle = suspendCoroutine { continuation ->
    val promise = object : Promise {
      override fun resolve(value: Any?) {
        val bundle = value as? Bundle
        if (bundle == null) {
          continuation.resumeWithException(
            CodedException(ERROR_PERMISSIONS_UNAVAILABLE, "Permissions module returned an invalid response", null),
          )
        } else {
          continuation.resume(bundle)
        }
      }

      override fun reject(code: String?, message: String?, cause: Throwable?) {
        continuation.resumeWithException(CodedException(code, message, cause))
      }
    }
    if (shouldAsk) {
      Permissions.askForPermissionsWithPermissionsManager(permissions, promise, *permissionNames)
    } else {
      Permissions.getPermissionsWithPermissionsManager(permissions, promise, *permissionNames)
    }
  }

  companion object {
    private const val MODULE_NAME = "ExpoPlatformLocation"
    private const val TAG = "ExpoPlatformLocation"
    private const val LOCATION_EVENT = "onLocationUpdate"
    private const val LOCATION_ERROR_EVENT = "onLocationError"
    private const val ACCURACY_HIGH = 4
    private const val MIN_LOCATION_INTERVAL_MS = 500L
    private const val CURRENT_LOCATION_TIMEOUT_MS = 30_000L
    private const val MAX_CURRENT_FIX_AGE_MS = 30_000L
    private const val GEOCODER_TIMEOUT_MS = 10_000L
    private const val ERROR_UNAUTHORIZED = "E_LOCATION_UNAUTHORIZED"
    private const val ERROR_SERVICES_DISABLED = "E_LOCATION_SERVICES_DISABLED"
    private const val ERROR_UNAVAILABLE = "E_LOCATION_UNAVAILABLE"
    private const val ERROR_TIMEOUT = "E_LOCATION_TIMEOUT"
    private const val ERROR_REQUEST_FAILED = "E_LOCATION_REQUEST_FAILED"
    private const val ERROR_DUPLICATE_WATCH = "E_LOCATION_DUPLICATE_WATCH"
    private const val ERROR_GEOCODER_UNAVAILABLE = "E_GEOCODER_UNAVAILABLE"
    private const val ERROR_GEOCODER_FAILED = "E_GEOCODER_FAILED"
    private const val ERROR_GEOCODER_TIMEOUT = "E_GEOCODER_TIMEOUT"
    private const val ERROR_PERMISSIONS_UNAVAILABLE = "E_PERMISSIONS_UNAVAILABLE"
  }
}

// Abstract before API 30, where the system still calls all three.
private abstract class PlatformLocationListener : LocationListener {
  override fun onProviderEnabled(provider: String) {}

  override fun onProviderDisabled(provider: String) {}

  @Deprecated("Deprecated in API 29; still called on older releases")
  override fun onStatusChanged(provider: String?, status: Int, extras: Bundle?) {}
}

@OptimizedRecord
internal class PlatformLocationOptions(
  @Field var accuracy: Int = 3,
  @Field var distanceInterval: Double? = null,
  @Field var mayShowUserSettingsDialog: Boolean = true,
  @Field var timeInterval: Long? = null,
) : Record

@OptimizedRecord
internal class ReverseGeocodeInput(
  @Field var latitude: Double,
  @Field var longitude: Double,
) : Record
