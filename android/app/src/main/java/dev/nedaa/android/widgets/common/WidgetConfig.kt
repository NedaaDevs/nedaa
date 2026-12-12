package dev.nedaa.android.widgets.common

import android.app.LocaleManager
import android.content.Context
import android.content.res.Resources
import android.os.Build
import android.content.res.Configuration
import android.view.View
import dev.nedaa.android.R
import java.util.Locale
import java.util.TimeZone

/**
 * How a widget formats itself: strings, dates, digits and direction. They follow the requested
 * language (the phone's, or the app's with the Settings > Widgets switch on) if its widget
 * strings are complete, and English otherwise.
 */
data class WidgetConfig(
    /** The widget's language. Strings, dates and times resolve against it. */
    val locale: Locale,
    val arabicNumerals: Boolean,
    /** The user's location zone, so a widget's "today" is the day the app is showing. */
    val timezone: TimeZone,
    val hijriDaysOffset: Int,
    /** The launcher lays out against [locale], so rows are reversed. */
    val mirrored: Boolean = false,
    /** The language the snapshot's text was written in; null when unknown. */
    val textLanguage: String? = null,
) {
    /** True when [locale] reads right to left. */
    val rtl: Boolean get() = isRtl(locale)

    /** Snapshot text when it is in this widget's language, else null. */
    fun snapshotText(text: String?): String? =
        text?.takeIf { it.isNotEmpty() && textLanguage == locale.language }

    /** [base] with its resources resolved in this widget's language. */
    fun localized(base: Context): Context {
        val current = base.resources.configuration
        val first = if (current.locales.isEmpty) null else current.locales[0]
        val wanted = localeChange(first, locale) ?: return base
        // A bare `locale` in this block is Configuration's own field, so pass a local.
        val config = Configuration(current).apply {
            setLocale(wanted)
            setLayoutDirection(wanted)
        }
        return base.createConfigurationContext(config)
    }

    /**
     * Normalize digits to the numeral style this widget shows. Formatters follow
     * the locale, so digits arrive in either style and both need a conversion.
     */
    fun localizeNumber(value: String): String {
        val builder = StringBuilder(value.length)
        for (c in value) {
            val digit = when {
                c in '0'..'9' -> c - '0'
                c in ARABIC_DIGITS -> ARABIC_DIGITS.indexOf(c)
                c in PERSIAN_DIGITS -> PERSIAN_DIGITS.indexOf(c)
                else -> -1
            }
            builder.append(
                if (digit < 0) c
                else if (arabicNumerals) ARABIC_DIGITS[digit]
                else WESTERN_DIGITS[digit]
            )
        }
        return builder.toString()
    }

    fun localizeNumber(value: Int): String = localizeNumber(value.toString())

    companion object {
        private val WESTERN_DIGITS = charArrayOf('0', '1', '2', '3', '4', '5', '6', '7', '8', '9')
        private val ARABIC_DIGITS = charArrayOf('٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩')
        private val PERSIAN_DIGITS = charArrayOf('۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹')

        private val RTL_LANGUAGES = setOf("ar", "ur", "fa", "he", "iw")

        internal fun isRtl(locale: Locale): Boolean = locale.language in RTL_LANGUAGES

        /** What [localized] asks for: [widget], or null if [currentFirst] is it. */
        internal fun localeChange(currentFirst: Locale?, widget: Locale): Locale? =
            widget.takeUnless { it == currentFirst }

        /** The Settings > Widgets choice to draw widgets in the app's language; missing means off. */
        const val KEY_APP_LANGUAGE = "widgetUseAppLanguage"

        fun get(context: Context): WidgetConfig {
            val useApp = context.getSharedPreferences(WidgetHeartbeat.PREFS, Context.MODE_PRIVATE)
                .getBoolean(KEY_APP_LANGUAGE, false)
            val system = systemLocale(context)
            val phone = phoneLocale(Build.VERSION.SDK_INT, system, systemResourcesLocale())
            return resolve(WidgetSnapshot.load(context)?.config, phone, useApp, launcherRtl(system)) {
                markerIn(context, it)
            }
        }

        /**
         * The config for the language the widget asks for, gated on [marker]: the completeness
         * marker as that language's resources resolve it.
         */
        internal fun resolve(
            snapshot: SnapshotConfig?,
            phone: Locale,
            useApp: Boolean,
            launcherRtl: Boolean,
            marker: (Locale) -> String,
        ): WidgetConfig {
            val requested = chosenLocale(phone, snapshot?.language, useApp)
            return fromSnapshot(
                snapshot,
                requested,
                launcherRtl,
                stringsComplete = sameLanguage(Locale.forLanguageTag(marker(requested)), requested),
            )
        }

        /** The language a widget asks for: the app's when [useApp] and it is known, else the phone's. */
        internal fun chosenLocale(phone: Locale, appLanguage: String?, useApp: Boolean): Locale =
            appLanguage?.takeIf { useApp && it.isNotEmpty() }?.let(Locale::forLanguageTag) ?: phone

        // The completeness marker as [locale]'s resources resolve it.
        private fun markerIn(context: Context, locale: Locale): String {
            val current = context.resources.configuration
            if (current.locales.size() > 0 && sameLanguage(current.locales[0], locale)) {
                return context.getString(R.string.widget_strings_language)
            }
            val config = Configuration(current).apply { setLocale(locale) }
            return context.createConfigurationContext(config).getString(R.string.widget_strings_language)
        }

        /** Whether two locales share a language, legacy codes ("in", "iw") included. */
        internal fun sameLanguage(a: Locale, b: Locale): Boolean = languageOf(a) == languageOf(b)

        // Both sides pass through the same tag round trip, so each code lands on one spelling.
        private fun languageOf(locale: Locale): String = Locale.forLanguageTag(locale.toLanguageTag()).language

        /**
         * [requested] is the language the widget asks for, the phone's or the app's. It is the
         * widget's language when [stringsComplete] says its widget strings are all translated;
         * otherwise the whole widget is English, so no row mixes two languages.
         * [launcherRtl] is the direction rows lay out in.
         */
        internal fun fromSnapshot(
            config: SnapshotConfig?,
            requested: Locale,
            launcherRtl: Boolean = isRtl(requested),
            stringsComplete: Boolean = true,
        ): WidgetConfig {
            val locale = if (stringsComplete) requested else Locale.ENGLISH
            val useWestern = config?.useWesternNumerals ?: false
            val arabicNumerals = locale.language == "ar" && !useWestern
            val zone = config?.timezone?.takeIf { it.isNotEmpty() }?.let { TimeZone.getTimeZone(it) }
                ?: TimeZone.getDefault()
            return WidgetConfig(
                locale,
                arabicNumerals,
                zone,
                config?.hijriDaysOffset ?: 0,
                mirrored = isRtl(locale) != launcherRtl,
                textLanguage = config?.language,
            )
        }

        // The phone's language, never Nedaa's own: API 33+ resources carry the app's.
        // launcherRtl reads the phone the same way, so language and direction agree.
        internal fun phoneLocale(sdk: Int, systemLocale: Locale?, systemResources: Locale): Locale =
            systemLocale?.takeIf { sdk >= Build.VERSION_CODES.TIRAMISU } ?: systemResources

        // The system resources' first language, or the JVM default when empty.
        private fun systemResourcesLocale(): Locale {
            val locales = Resources.getSystem().configuration.locales
            return if (locales.isEmpty) Locale.getDefault() else locales[0]
        }

        /**
         * The phone's own language, the one the launcher inflates widgets in. In-process system
         * resources carry the per-app language on API 33+, so there it comes from LocaleManager.
         * Null when the platform does not say.
         */
        internal fun systemLocale(context: Context): Locale? =
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                context.getSystemService(LocaleManager::class.java)?.systemLocales
                    ?.takeUnless { it.isEmpty }?.get(0)
            } else {
                null
            }

        /** The launcher's direction, read from the platform. */
        private fun launcherRtl(system: Locale?): Boolean {
            val resourcesRtl =
                Resources.getSystem().configuration.layoutDirection == View.LAYOUT_DIRECTION_RTL
            return launcherRtl(Build.VERSION.SDK_INT, system, resourcesRtl)
        }

        /**
         * The launcher inflates widgets in the system language. In-process system
         * resources carry the per-app language, so API 33+ uses the system locale.
         */
        internal fun launcherRtl(sdk: Int, systemLocale: Locale?, systemResourcesRtl: Boolean): Boolean =
            if (sdk >= Build.VERSION_CODES.TIRAMISU && systemLocale != null) {
                isRtl(systemLocale)
            } else {
                systemResourcesRtl
            }
    }
}
