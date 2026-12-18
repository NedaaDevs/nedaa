import AVFoundation
import AudioToolbox
import MediaPlayer
#if canImport(UIKit)
import UIKit
#endif

class AlarmAudioManager: NSObject, AVAudioPlayerDelegate {
    static let shared = AlarmAudioManager()
    // Matches MIN_ALARM_VOLUME in JS and MIN_VOLUME on Android.
    static let minimumVolume: Float = 0.25

    private let queue = DispatchQueue(label: "expo.alarm.audio")

    private var _audioPlayer: AVAudioPlayer?
    private var _isPlaying = false
    private var _isPreviewMode = false
    private var _volume: Float = 1.0
    private var _retryCount = 0
    private let maxRetries = 3
    private var _retryWorkItem: DispatchWorkItem?

    private var _vibrationTimer: Timer?
    private var _isVibrating = false

    private var _volumeObservation: NSKeyValueObservation?
    private var _targetVolume: Float?
    private var _volumeView: MPVolumeView?

    private var _keepAlivePlayer: AVAudioPlayer?
    private var _isKeepAliveActive = false

    private let savedVolumeKey = "savedSystemVolume"

    private var _onPlaybackFinished: (() -> Void)?

    // MARK: - Thread-safe accessors

    private var audioPlayer: AVAudioPlayer? {
        get { queue.sync { _audioPlayer } }
        set { queue.sync { _audioPlayer = newValue } }
    }
    private var isPlaying: Bool {
        get { queue.sync { _isPlaying } }
        set { queue.sync { _isPlaying = newValue } }
    }
    private var isPreviewMode: Bool {
        get { queue.sync { _isPreviewMode } }
        set { queue.sync { _isPreviewMode = newValue } }
    }
    private var volume: Float {
        get { queue.sync { _volume } }
        set { queue.sync { _volume = newValue } }
    }
    private var retryCount: Int {
        get { queue.sync { _retryCount } }
        set { queue.sync { _retryCount = newValue } }
    }
    private var retryWorkItem: DispatchWorkItem? {
        get { queue.sync { _retryWorkItem } }
        set { queue.sync { _retryWorkItem = newValue } }
    }
    private var vibrationTimer: Timer? {
        get { queue.sync { _vibrationTimer } }
        set { queue.sync { _vibrationTimer = newValue } }
    }
    private var isVibrating: Bool {
        get { queue.sync { _isVibrating } }
        set { queue.sync { _isVibrating = newValue } }
    }
    private var volumeObservation: NSKeyValueObservation? {
        get { queue.sync { _volumeObservation } }
        set { queue.sync { _volumeObservation = newValue } }
    }
    private var targetVolume: Float? {
        get { queue.sync { _targetVolume } }
        set { queue.sync { _targetVolume = newValue } }
    }
    private var volumeView: MPVolumeView? {
        get { queue.sync { _volumeView } }
        set { queue.sync { _volumeView = newValue } }
    }
    private var keepAlivePlayer: AVAudioPlayer? {
        get { queue.sync { _keepAlivePlayer } }
        set { queue.sync { _keepAlivePlayer = newValue } }
    }
    private var isKeepAliveActive: Bool {
        get { queue.sync { _isKeepAliveActive } }
        set { queue.sync { _isKeepAliveActive = newValue } }
    }
    var onPlaybackFinished: (() -> Void)? {
        get { queue.sync { _onPlaybackFinished } }
        set { queue.sync { _onPlaybackFinished = newValue } }
    }

    private override init() {
        super.init()
        setupInterruptionHandling()
    }

    deinit {
        NotificationCenter.default.removeObserver(self)
    }

    // MARK: - AVAudioPlayerDelegate

    func audioPlayerDidFinishPlaying(_ player: AVAudioPlayer, successfully flag: Bool) {
        let preview = isPreviewMode
        log("Audio finished playing, success: \(flag), preview mode: \(preview)")
        if preview {
            isPlaying = false
            isPreviewMode = false
            let callback = onPlaybackFinished
            callback?()
        }
    }

    private func log(_ message: String) {
        if #available(iOS 14.0, *) {
            NativeLogger.shared.audio(message)
        }
        PersistentLog.shared.audio(message)
    }

    private func logError(_ message: String) {
        if #available(iOS 14.0, *) {
            NativeLogger.shared.audioError(message)
        }
        PersistentLog.shared.audio(message)
    }

    /// `domain=<d> code=<n>`, plus `fourcc='<abcd>'` when the code spells one:
    /// audio session codes are four-character codes, such as '!int' for
    /// cannotInterruptOthers.
    private func sessionErrorCode(_ error: NSError) -> String {
        let code = UInt32(truncatingIfNeeded: error.code)
        let bytes = [24, 16, 8, 0].map { UInt8((code >> $0) & 0xFF) }
        let base = PersistentLog.errorCode(error)
        guard bytes.allSatisfy({ (0x20...0x7E).contains($0) }) else { return base }
        return base + " fourcc='\(String(decoding: bytes, as: UTF8.self))'"
    }

    #if canImport(UIKit)
    private func getAppStateString() -> String {
        let appState = UIApplication.shared.applicationState
        switch appState {
        case .active: return "ACTIVE"
        case .inactive: return "INACTIVE"
        case .background: return "BACKGROUND"
        @unknown default: return "UNKNOWN"
        }
    }
    #endif

    func setVolume(_ newVolume: Float) {
        let clamped = max(0, min(1, newVolume))
        volume = clamped
        audioPlayer?.volume = clamped
        log("Volume set to: \(clamped)")
    }

    func getVolume() -> Float {
        return volume
    }

    func saveSystemVolume() {
        // Check persisted value first (survives app kills)
        if UserDefaults.standard.object(forKey: savedVolumeKey) != nil {
            log("System volume already saved (persisted), skipping")
            return
        }
        let audioSession = AVAudioSession.sharedInstance()
        let volume = audioSession.outputVolume
        UserDefaults.standard.set(volume, forKey: savedVolumeKey)
        log("Saved system volume: \(volume)")
    }

    func restoreSystemVolume() {
        guard UserDefaults.standard.object(forKey: savedVolumeKey) != nil else {
            log("No saved volume to restore")
            return
        }
        let saved = UserDefaults.standard.float(forKey: savedVolumeKey)
        log("Restoring system volume to: \(saved)")
        setSystemVolume(saved) { [weak self] restored in
            guard let self = self else { return }
            if restored {
                UserDefaults.standard.removeObject(forKey: self.savedVolumeKey)
                self.log("System volume restored, saved key cleared")
            } else {
                self.log("No volume view to restore through; keeping saved volume for later")
            }
        }
    }

    @discardableResult
    func configureSession() -> Bool {
        do {
            let session = AVAudioSession.sharedInstance()

            // .playback category: continues in silent mode and when screen locked
            try session.setCategory(
                .playback,
                mode: .default,
                options: []
            )

            // .notifyOthersOnDeactivation only applies when deactivating; on activation
            // it is meaningless, so activate with no options.
            try session.setActive(true)

            if #available(iOS 15.0, *) {
                try session.setPrefersNoInterruptionsFromSystemAlerts(true)
            }

            log("Session configured (playback, active)")
            return true
        } catch let error as NSError {
            logError("Sound session failed: \(sessionErrorCode(error)) keepAlive=\(isKeepAliveActive)")
            if let underlying = error.userInfo[NSUnderlyingErrorKey] as? NSError {
                logError("  Underlying: \(sessionErrorCode(underlying))")
            }
            // A background app holding a non-mixable category is refused the session. Mixing
            // is still permitted there, so fall back to it rather than ring silently.
            if error.code == AVAudioSession.ErrorCode.cannotInterruptOthers.rawValue {
                return configureMixableSession()
            }
            return false
        }
    }

    private func configureMixableSession() -> Bool {
        do {
            let session = AVAudioSession.sharedInstance()
            try session.setCategory(.playback, mode: .default, options: [.mixWithOthers])
            try session.setActive(true)
            log("Session configured (playback, mixWithOthers) — cannot interrupt others")
            return true
        } catch let error as NSError {
            logError("Mixable sound session failed: \(sessionErrorCode(error))")
            return false
        }
    }

    /// False when this call starts nothing: already playing, no file, or a failed play.
    @discardableResult
    func startAlarmSound(soundName: String = "beep", isPreview: Bool = false) -> Bool {
        retryWorkItem?.cancel()
        retryWorkItem = nil

        // The sound is named only once it resolves to a bundled file ("Playback started"):
        // a name with no bundled file may be a custom sound's, named after the user's own file.
        log("Starting alarm sound: isPlaying=\(isPlaying), retry=\(retryCount)/\(maxRetries), preview=\(isPreview)")

        guard !isPlaying else {
            log("Already playing, ignoring")
            retryCount = 0
            return false
        }

        isPreviewMode = isPreview

        let sessionConfigured = configureSession()

        if !sessionConfigured {
            if retryCount < maxRetries {
                retryCount += 1
                let delay = Double(retryCount) * 0.5
                log("Session failed, retry \(retryCount)/\(maxRetries) in \(delay)s")

                let workItem = DispatchWorkItem { [weak self] in
                    self?.startAlarmSound(soundName: soundName, isPreview: isPreview)
                }
                retryWorkItem = workItem
                DispatchQueue.main.asyncAfter(deadline: .now() + delay, execute: workItem)
                return true
            } else {
                logError("Max retries (\(maxRetries)) exceeded, proceeding anyway")
            }
        }

        guard let url = findSoundFile(named: soundName) else {
            logError("Sound file not found, nothing played")
            return false
        }

        do {
            let player = try AVAudioPlayer(contentsOf: url)
            let currentVolume = volume
            player.delegate = self
            player.numberOfLoops = isPreview ? 0 : -1
            player.volume = currentVolume
            player.prepareToPlay()
            let success = player.play()
            audioPlayer = player
            isPlaying = success

            if success {
                log("Playback started: \(url.lastPathComponent)")
                retryCount = 0
            } else {
                logError("play() returned false - audio session issue?")
                if retryCount < maxRetries {
                    retryCount += 1
                    let delay = Double(retryCount) * 0.5
                    log("play() failed, retry \(retryCount)/\(maxRetries) in \(delay)s")

                    let workItem = DispatchWorkItem { [weak self] in
                        self?.audioPlayer = nil
                        self?.startAlarmSound(soundName: soundName, isPreview: isPreview)
                    }
                    retryWorkItem = workItem
                    DispatchQueue.main.asyncAfter(deadline: .now() + delay, execute: workItem)
                    return true
                }
            }
            return success
        } catch let error as NSError {
            logError("Play error: \(PersistentLog.errorCode(error))")
            return false
        }
    }

    func stopAlarmSound() {
        retryWorkItem?.cancel()
        retryWorkItem = nil
        retryCount = 0

        log("Stopping alarm sound")
        let player = audioPlayer
        player?.stop()
        audioPlayer = nil
        isPlaying = false
        isPreviewMode = false

        if !isKeepAliveActive {
            do {
                try AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
            } catch let error as NSError {
                logError("Deactivate error: \(PersistentLog.errorCode(error))")
            }
        }
    }

    func isCurrentlyPlaying() -> Bool {
        return isPlaying
    }

    func startContinuousVibration() {
        guard !isVibrating else { return }

        log("Starting vibration")
        isVibrating = true
        DispatchQueue.main.async { [weak self] in self?.syncVibrationTimer() }
    }

    func stopContinuousVibration() {
        guard isVibrating else { return }

        log("Stopping vibration")
        isVibrating = false
        DispatchQueue.main.async { [weak self] in self?.syncVibrationTimer() }
    }

    // Main queue only: the timer follows the flag, so a start and a stop
    // from different threads cannot leave a timer the flag does not own.
    private func syncVibrationTimer() {
        guard isVibrating else {
            vibrationTimer?.invalidate()
            vibrationTimer = nil
            return
        }
        guard vibrationTimer == nil else { return }
        vibrationTimer = Timer.scheduledTimer(withTimeInterval: 1.0, repeats: true) { [weak self] _ in
            guard self?.isVibrating == true else { return }
            AudioServicesPlaySystemSound(kSystemSoundID_Vibrate)
        }
        AudioServicesPlaySystemSound(kSystemSoundID_Vibrate)
    }

    func isCurrentlyVibrating() -> Bool {
        return isVibrating
    }

    func startVolumeMonitoring(targetVolume: Float) {
        log("Starting volume monitoring, target: \(targetVolume)")
        self.targetVolume = targetVolume

        DispatchQueue.main.async { [weak self] in
            guard let self = self else { return }

            if self.volumeView == nil {
                self.volumeView = MPVolumeView(frame: CGRect(x: -1000, y: -1000, width: 1, height: 1))
                if let windowScene = UIApplication.shared.connectedScenes.first as? UIWindowScene,
                   let window = windowScene.windows.first {
                    window.addSubview(self.volumeView!)
                }
            }

            let session = AVAudioSession.sharedInstance()
            self.volumeObservation = session.observe(\.outputVolume, options: [.new]) { [weak self] session, change in
                guard let self = self,
                      let target = self.targetVolume,
                      let newVolume = change.newValue else { return }

                if abs(newVolume - target) > 0.01 {
                    self.log("Volume changed to \(newVolume), resetting to \(target)")
                    self.setSystemVolume(target)
                }
            }

            if session.outputVolume != targetVolume {
                self.setSystemVolume(targetVolume)
            }
        }
    }

    func stopVolumeMonitoring() {
        let observation = volumeObservation
        observation?.invalidate()
        volumeObservation = nil
        targetVolume = nil

        DispatchQueue.main.async { [weak self] in
            let view = self?.volumeView
            view?.removeFromSuperview()
            self?.volumeView = nil
        }
    }

    private func setSystemVolume(_ volume: Float, completion: ((Bool) -> Void)? = nil) {
        DispatchQueue.main.async { [weak self] in
            guard let volumeView = self?.volumeView else {
                completion?(false)
                return
            }
            var didSet = false
            for subview in volumeView.subviews {
                if let slider = subview as? UISlider {
                    slider.value = volume
                    didSet = true
                    break
                }
            }
            completion?(didSet)
        }
    }

    func stopAll() {
        log("Stopping all audio effects")
        // Stop keep-alive first so stopAlarmSound's !isKeepAliveActive guard passes and
        // deactivates the session; otherwise the session is left active after stopAll.
        stopQuietKeepAlive()
        stopAlarmSound()
        stopContinuousVibration()
        restoreSystemVolume()
        stopVolumeMonitoring()
    }

    /// Plays alarm sound at inaudible volume (0.001) to keep app alive in background.
    /// Volume 0.0 gets optimized away and iOS kills the app.
    func startQuietKeepAlive(soundName: String = "beep") {
        if isKeepAliveActive {
            if keepAlivePlayer?.isPlaying == true {
                return
            }
            log("Keep-alive player not playing, restarting")
            isKeepAliveActive = false
        }

        log("Starting quiet keep-alive")

        do {
            // .mixWithOthers allows other audio to play (doesn't interrupt music/podcasts),
            // unlike the loud alarm which uses no mixing options
            try AVAudioSession.sharedInstance().setCategory(
                .playback,
                mode: .default,
                options: [.mixWithOthers]
            )
            try AVAudioSession.sharedInstance().setActive(true)

            guard let url = findSoundFile(named: soundName) else {
                logError("Keep-alive audio file not found")
                return
            }

            let player = try AVAudioPlayer(contentsOf: url)
            player.numberOfLoops = -1
            player.volume = 0.001
            player.prepareToPlay()

            let success = player.play()
            keepAlivePlayer = player
            isKeepAliveActive = success

            if success {
                log("Quiet keep-alive started")

                DispatchQueue.main.asyncAfter(deadline: .now() + 2) { [weak self] in
                    guard let self = self, self.isKeepAliveActive else { return }
                    if !(self.keepAlivePlayer?.isPlaying ?? false) {
                        self.logError("Keep-alive stopped playing after 2s")
                    }
                }
            } else {
                logError("Keep-alive play() returned false")
            }
        } catch let error as NSError {
            logError("Keep-alive failed: \(sessionErrorCode(error))")
        }
    }

    func stopQuietKeepAlive() {
        guard isKeepAliveActive else { return }

        log("Stopping quiet keep-alive")
        let player = keepAlivePlayer
        player?.stop()
        keepAlivePlayer = nil
        isKeepAliveActive = false
    }

    func isKeepAliveRunning() -> Bool {
        return isKeepAliveActive
    }

    /// Transition from quiet keep-alive to loud alarm (called when observer detects hardware dismiss)
    func transitionToLoudAlarm(soundName: String = "beep", alarmVolume requestedVolume: Float = 1.0) {
        // A saved 0 predates the floor; it would pin the system volume at 0.
        let alarmVolume = max(requestedVolume, Self.minimumVolume)
        log("Transitioning to loud alarm, volume: \(alarmVolume)")

        stopContinuousVibration()

        // Save system volume before we change it
        saveSystemVolume()

        // Set the alarm volume for audio player
        volume = alarmVolume

        // Reconfigure while the keep-alive player still holds the session. Releasing it first
        // leaves the app with nothing playing, and iOS then refuses a non-mixable activation
        // from the background with AVAudioSessionErrorCodeCannotInterruptOthers.
        if !configureSession() {
            logError("Continuing anyway - vibration still works, audio works in foreground")
        }

        if isKeepAliveActive {
            let player = keepAlivePlayer
            player?.stop()
            keepAlivePlayer = nil
            isKeepAliveActive = false
        }

        DispatchQueue.main.async { [weak self] in
            guard let self = self else { return }
            self.startAlarmSound(soundName: soundName)
            self.startContinuousVibration()
            self.startVolumeMonitoring(targetVolume: alarmVolume)
        }
    }

    private func setupInterruptionHandling() {
        NotificationCenter.default.addObserver(
            self,
            selector: #selector(handleInterruption),
            name: AVAudioSession.interruptionNotification,
            object: nil
        )
    }

    @objc private func handleInterruption(_ notification: Notification) {
        guard let userInfo = notification.userInfo,
              let typeValue = userInfo[AVAudioSessionInterruptionTypeKey] as? UInt,
              let type = AVAudioSession.InterruptionType(rawValue: typeValue) else {
            return
        }

        switch type {
        case .began:
            log("Interrupted - audio paused by system")

        case .ended:
            guard let optionsValue = userInfo[AVAudioSessionInterruptionOptionKey] as? UInt else {
                return
            }
            let options = AVAudioSession.InterruptionOptions(rawValue: optionsValue)

            if options.contains(.shouldResume) {
                configureSession()
                if isPlaying {
                    audioPlayer?.play()
                }
                if isKeepAliveActive {
                    keepAlivePlayer?.play()
                }
                log("Resumed after interruption (playing=\(isPlaying), keepAlive=\(isKeepAliveActive))")
            }

        @unknown default:
            break
        }
    }

    private func findSoundFile(named name: String) -> URL? {
        return AlarmSoundResolver.url(named: name)
    }
}

/// Resolves a stored sound setting, which holds an extension-less base name, to the
/// bundled file it refers to. Shared so that in-app playback, alarm scheduling and the
/// bypass backup cannot drift apart on which extensions count or which file wins.
enum AlarmSoundResolver {
    static let extensions = ["caf", "mp3", "wav", "m4a"]

    static func url(named name: String) -> URL? {
        guard !name.isEmpty else { return nil }
        for ext in extensions {
            if let url = Bundle.main.url(forResource: name, withExtension: ext) {
                return url
            }
        }
        return nil
    }

    /// The file name AlarmKit is given for a custom alert sound.
    static func fileName(named name: String) -> String? {
        return url(named: name)?.lastPathComponent
    }
}
