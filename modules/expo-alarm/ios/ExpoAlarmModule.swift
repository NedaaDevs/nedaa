import ExpoModulesCore
import ActivityKit
import SQLite3
import UserNotifications
import BackgroundTasks

#if canImport(AlarmKit)
import AlarmKit
import AppIntents
#endif

// Module's own copy — widget uses ios/Shared/AlarmActivityAttributes.swift,
// but this pod can't access app target files directly
@available(iOS 16.2, *)
public struct AlarmActivityAttributes: ActivityAttributes {
    public struct ContentState: Codable, Hashable {
        public var state: String
        public var remainingSeconds: Int?

        public init(state: String, remainingSeconds: Int? = nil) {
            self.state = state
            self.remainingSeconds = remainingSeconds
        }
    }

    public var alarmId: String
    public var alarmType: String
    public var title: String
    public var triggerTime: Date

    public init(alarmId: String, alarmType: String, title: String, triggerTime: Date) {
        self.alarmId = alarmId
        self.alarmType = alarmType
        self.title = title
        self.triggerTime = triggerTime
    }
}

// The alarm sound comes from the saved per-type settings, not from this record, because
// the scheduler never sends one. openText is unused on iOS; both fields are kept for a
// shared cross-platform shape.
struct ScheduleAlarmOptions: Record {
    @Field var id: String = ""
    @Field var triggerTimestamp: Double = 0
    @Field var title: String = ""
    @Field var alarmType: String = ""
    @Field var sound: String = ""
    @Field var dismissText: String = ""
    @Field var openText: String = ""
    @Field var countdown: Bool = false
}

public class ExpoAlarmModule: Module {

    private var _scheduledAlarmIds: Set<String> = []
    private let alarmIdsLock = NSLock()

    // AlarmKit needs iOS 26.1, so below it every alarm call is refused. A static
    // initializer runs once, so the line is written once per process.
    private static let unsupportedLogged: Void = {
        let os = ProcessInfo.processInfo.operatingSystemVersion
        #if canImport(AlarmKit)
        let builtWithAlarmKit = true
        #else
        let builtWithAlarmKit = false
        #endif
        PersistentLog.shared.alarm(
            "AlarmKit not supported: iOS \(os.majorVersion).\(os.minorVersion).\(os.patchVersion)"
                + " builtWithAlarmKit=\(builtWithAlarmKit), alarm calls refused")
    }()

    private func logAlarmKitUnsupported() {
        _ = Self.unsupportedLogged
    }

    private func withAlarmIds<T>(_ body: (inout Set<String>) -> T) -> T {
        alarmIdsLock.lock()
        defer { alarmIdsLock.unlock() }
        return body(&_scheduledAlarmIds)
    }

    public func definition() -> ModuleDefinition {
        Name("ExpoAlarm")

        Events("onPlaybackFinished", "onBackgroundTimeExpiring")

        OnDestroy {
            // Ids that a reloaded JS began would otherwise hold the task.
            BackgroundWorkRegistry.endAll()
        }

        OnCreate { [self] in
            // Legacy entries are keyed "friday" but fired alarms look up "jummah"; rename,
            // keeping an existing "jummah" entry if both are present. Idempotent per launch.
            // TODO(jummah-migration): remove once the installed base has updated past 2.10.
            let defaults = UserDefaults.standard
            if let legacy = defaults.dictionary(forKey: "alarm_settings_friday") {
                if defaults.dictionary(forKey: "alarm_settings_jummah") == nil {
                    defaults.set(legacy, forKey: "alarm_settings_jummah")
                }
                defaults.removeObject(forKey: "alarm_settings_friday")
            }

            // JS stops its App Group database work as background time runs out.
            AppGroupBackgroundTime.shared.setOnExpire { [weak self] in
                self?.sendEvent("onBackgroundTimeExpiring", [:])
            }

            AlarmObserver.startObserving()

            let dbAlarmIds = AlarmDatabase.shared.getAllAlarmIds()
            self.withAlarmIds { ids in
                for id in dbAlarmIds {
                    ids.insert(id)
                }
            }

            // Set up playback finished callback
            AlarmAudioManager.shared.onPlaybackFinished = { [weak self] in
                self?.sendEvent("onPlaybackFinished", [:])
            }
        }

        AsyncFunction("isAlarmKitAvailable") { () -> Bool in
            #if canImport(AlarmKit)
            if #available(iOS 26.1, *) {
                return true
            }
            #endif
            return false
        }

        AsyncFunction("areLiveActivitiesEnabled") { () -> Bool in
            if #available(iOS 16.1, *) {
                return ActivityAuthorizationInfo().areActivitiesEnabled
            }
            return false
        }

        Function("getBackgroundRefreshStatus") { () -> String in
            let status = UIApplication.shared.backgroundRefreshStatus
            switch status {
            case .available:
                return "available"
            case .denied:
                return "denied"
            case .restricted:
                return "restricted"
            @unknown default:
                return "unknown"
            }
        }

        AsyncFunction("requestAuthorization") { (promise: Promise) in
            self.resolveAuthorizationStatus(promise: promise)
        }

        AsyncFunction("getAuthorizationStatus") { (promise: Promise) in
            self.readAuthorizationStatus(promise: promise)
        }

        AsyncFunction("scheduleAlarm") { (options: ScheduleAlarmOptions, promise: Promise) in
            #if canImport(AlarmKit)
            let id = options.id
            let triggerTimestamp = options.triggerTimestamp
            let title = options.title
            let alarmType = options.alarmType
            let dismissText = options.dismissText
            let countdown = options.countdown
            if #available(iOS 26.1, *) {
                Task {
                    do {
                        let triggerDate = Date(timeIntervalSince1970: triggerTimestamp / 1000.0)
                        let secondsUntilAlarm = triggerDate.timeIntervalSince(Date())

                        PersistentLog.shared.alarm("Scheduling alarm \(id.prefix(8)) type=\(alarmType) in \(Int(secondsUntilAlarm))s")

                        let schedule = Alarm.Schedule.fixed(triggerDate)

                        let stopButton = AlarmButton(
                            text: LocalizedStringResource(
                                stringLiteral: dismissText.isEmpty ? AlarmCopy.text("stop", fallback: "Stop") : dismissText),
                            textColor: .white,
                            systemImageName: "stop.circle.fill"
                        )

                        let alertPresentation = AlarmPresentation.Alert(
                            title: LocalizedStringResource(stringLiteral: title),
                            stopButton: stopButton
                        )

                        let stopIntent = AlarmIntentFactory.stopIntent(
                            alarmId: id, alarmType: alarmType, title: title)

                        guard let alarmUUID = UUID(uuidString: id) else {
                            promise.reject("ERR_INVALID_UUID", "Invalid alarm ID: \(id)")
                            return
                        }
                        try? AlarmObserver.removeOwnAlarm(alarmUUID)

                        let alertSound: AlertConfiguration.AlertSound
                        if let soundFile = self.alarmSoundFileName(for: alarmType) {
                            alertSound = .named(soundFile)
                        } else {
                            alertSound = .default
                        }

                        if countdown {
                            // Preview alarm: render a live countdown in the Dynamic Island /
                            // lock screen before firing, then present the alert with Stop.
                            let countdownDuration = Alarm.CountdownDuration(
                                preAlert: max(secondsUntilAlarm, 1),
                                postAlert: 300
                            )
                            let countdownPresentation = AlarmPresentation.Countdown(
                                title: LocalizedStringResource(stringLiteral: title)
                            )
                            let presentation = AlarmPresentation(
                                alert: alertPresentation,
                                countdown: countdownPresentation
                            )
                            let attributes = AlarmAttributes<NedaaAlarmMetadata>(
                                presentation: presentation,
                                tintColor: AlarmTint.color
                            )
                            // No schedule: preAlert already counts from now to the trigger.
                            // A schedule as well defers the countdown to that date and then
                            // runs preAlert again, alerting at twice the requested delay.
                            let config = AlarmManager.AlarmConfiguration(
                                countdownDuration: countdownDuration,
                                attributes: attributes,
                                stopIntent: stopIntent,
                                sound: alertSound
                            )
                            _ = try await AlarmManager.shared.schedule(id: alarmUUID, configuration: config)
                        } else {
                            let presentation = AlarmPresentation(
                                alert: alertPresentation
                            )
                            let attributes = AlarmAttributes<NedaaAlarmMetadata>(
                                presentation: presentation,
                                tintColor: AlarmTint.color
                            )
                            let config = AlarmManager.AlarmConfiguration.alarm(
                                schedule: schedule,
                                attributes: attributes,
                                stopIntent: stopIntent,
                                sound: alertSound
                            )
                            _ = try await AlarmManager.shared.schedule(id: alarmUUID, configuration: config)
                        }

                        self.withAlarmIds { $0.insert(id) }
                        // The same id is live again; its next removal is not the app's.
                        AlarmObserver.forgetOwnRemoval(alarmUUID)

                        AlarmDatabase.shared.saveAlarm(
                            id: id,
                            alarmType: alarmType,
                            title: title,
                            triggerTime: triggerTimestamp,
                            isBackup: false
                        )

                        AlarmDatabase.shared.clearCompleted(id: id)

                        AlarmBackgroundTaskManager.shared.scheduleWakeTask(
                            alarmTime: triggerDate,
                            alarmId: id
                        )

                        let keepAliveThreshold: TimeInterval = 10 * 60
                        if secondsUntilAlarm <= keepAliveThreshold {
                            AlarmAudioManager.shared.startQuietKeepAlive()
                            PersistentLog.shared.alarm("Keep-alive started (alarm < 10min)")

                            // The only point the app is reliably foregrounded before the alarm,
                            // and ActivityKit only permits starting an activity from there.
                            await AlarmObserver.startScheduledLiveActivity(
                                alarmId: id,
                                alarmType: alarmType,
                                title: title,
                                triggerTime: triggerDate
                            )

                            AlarmObserver.stopObserving()
                            AlarmObserver.startObserving()
                            PersistentLog.shared.alarm("Observer restarted for imminent alarm")
                        } else {
                            PersistentLog.shared.alarm("Keep-alive deferred to BGTask (alarm in \(Int(secondsUntilAlarm/60))min)")
                        }

                        PersistentLog.shared.alarm("Alarm scheduled successfully: \(id.prefix(8))")
                        promise.resolve(true)

                    } catch {
                        PersistentLog.shared.alarm("Schedule error: \(PersistentLog.errorCode(error))")
                        promise.reject("SCHEDULE_ERROR", error.localizedDescription)
                    }
                }
                return
            }
            #endif
            self.logAlarmKitUnsupported()
            promise.resolve(false)
        }

        AsyncFunction("cancelAlarm") { (id: String, promise: Promise) in
            #if canImport(AlarmKit)
            if #available(iOS 26.1, *) {
                Task {
                    // Left running, the activity shows the alarm as ringing at the trigger time.
                    for activity in Activity<AlarmActivityAttributes>.activities
                    where activity.attributes.alarmId == id {
                        await activity.end(nil, dismissalPolicy: .immediate)
                    }
                    do {
                        // A fired or stopped alarm is already gone, which is what cancel wants.
                        if let alarmId = UUID(uuidString: id),
                           (try? AlarmManager.shared.alarms)?.contains(where: { $0.id == alarmId }) ?? true {
                            try AlarmObserver.removeOwnAlarm(alarmId)
                        }
                        self.withAlarmIds { $0.remove(id) }
                        if self.withAlarmIds({ $0.isEmpty }) {
                            AlarmAudioManager.shared.stopQuietKeepAlive()
                        }
                        AlarmBackgroundTaskManager.shared.rescheduleForNextAlarm()
                        promise.resolve(true)
                    } catch {
                        PersistentLog.shared.alarm("Cancel failed for \(id.prefix(8)): \(PersistentLog.errorCode(error))")
                        promise.resolve(false)
                    }
                }
                return
            }
            #endif
            promise.resolve(false)
        }

        AsyncFunction("cancelAllAlarms") { (promise: Promise) in
            #if canImport(AlarmKit)
            if #available(iOS 26.1, *) {
                Task {
                    let idsToCancel = self.withAlarmIds { Array($0) }
                    for id in idsToCancel {
                        if let alarmId = UUID(uuidString: id) {
                            try? AlarmObserver.removeOwnAlarm(alarmId)
                        }
                    }
                    self.withAlarmIds { $0.removeAll() }

                    let backupIds = AlarmDatabase.shared.getBackupAlarmIds()
                    for id in backupIds {
                        if let alarmId = UUID(uuidString: id) {
                            try? AlarmObserver.removeOwnAlarm(alarmId)
                        }
                    }
                    AlarmDatabase.shared.deleteAllBackups()
                    AlarmDatabase.shared.deleteAllAlarms()

                    AlarmBackgroundTaskManager.shared.cancelWakeTask()
                    AlarmAudioManager.shared.stopQuietKeepAlive()

                    AlarmDatabase.shared.clearBypassState()
                    AlarmDatabase.shared.clearPendingChallenge()
                    let center = UNUserNotificationCenter.current()
                    center.removePendingNotificationRequests(withIdentifiers: AlarmObserver.bypassNotificationIds)

                    PersistentLog.shared.alarm("Cancelled all alarms, backups, BGTask, bypass, keep-alive")
                    promise.resolve(true)
                }
                return
            }
            #endif
            promise.resolve(nil)
        }

        Function("getScheduledAlarmIds") { () -> [String] in
            return self.withAlarmIds { Array($0) }
        }

        AsyncFunction("getAlarmKitAlarms") { (promise: Promise) in
            #if canImport(AlarmKit)
            if #available(iOS 26.1, *) {
                Task {
                    do {
                        let alarms = try AlarmManager.shared.alarms
                        var result: [[String: Any]] = []
                        for alarm in alarms {
                            var info: [String: Any] = [
                                "id": alarm.id.uuidString.lowercased(),
                                "state": String(describing: alarm.state)
                            ]
                            if let schedule = alarm.schedule {
                                switch schedule {
                                case .fixed(let date):
                                    info["triggerDate"] = date.timeIntervalSince1970 * 1000
                                    info["scheduleType"] = "fixed"
                                case .relative(let rel):
                                    info["scheduleType"] = "relative"
                                    info["hour"] = rel.time.hour
                                    info["minute"] = rel.time.minute
                                @unknown default:
                                    info["scheduleType"] = "unknown"
                                }
                            }
                            result.append(info)
                        }
                        promise.resolve(result)
                    } catch {
                        PersistentLog.shared.alarm("AlarmKit alarms read failed: \(PersistentLog.errorCode(error))")
                        promise.resolve([])
                    }
                }
                return
            }
            #endif
            promise.resolve([])
        }

        Function("markAlarmCompleted") { (id: String) -> Bool in
            AlarmDatabase.shared.markCompleted(id: id)
        }

        AsyncFunction("getCompletedAlarmIds") { () -> [String] in
            AlarmDatabase.shared.getCompletedAlarmIds()
        }

        // Resolves once the lock is released; `cutShort` is true when it rolled
        // back early because background time ran out.
        AsyncFunction("debugHoldAlarmDbWriteLock") { (seconds: Double, promise: Promise) in
            AlarmDatabase.shared.debugHoldWriteLock(seconds: seconds) { error, cutShort in
                if let error {
                    promise.reject("ERR_LOCK_HOLD", error)
                } else {
                    promise.resolve(["cutShort": cutShort])
                }
            }
        }

        // Background time around JS work on App Group databases.
        Function("beginBackgroundWork") { (name: String) -> Int in
            BackgroundWorkRegistry.begin(name: name)
        }

        Function("endBackgroundWork") { (id: Int) in
            BackgroundWorkRegistry.end(id: id)
        }

        Function("deleteAlarmFromDB") { (id: String) -> Bool in
            let deleted = AlarmDatabase.shared.deleteAlarm(id: id)
            AlarmBackgroundTaskManager.shared.rescheduleForNextAlarm()
            return deleted
        }

        AsyncFunction("startLiveActivity") { (
            alarmId: String,
            alarmType: String,
            title: String,
            triggerTimestamp: Double,
            initialState: String?,
            promise: Promise
        ) in
            if #available(iOS 16.2, *) {
                guard ActivityAuthorizationInfo().areActivitiesEnabled else {
                    promise.resolve(nil)
                    return
                }

                for activity in Activity<AlarmActivityAttributes>.activities {
                    Task {
                        let finalState = AlarmActivityAttributes.ContentState(state: "dismissed", remainingSeconds: nil)
                        await activity.end(ActivityContent(state: finalState, staleDate: nil), dismissalPolicy: .immediate)
                    }
                }

                let triggerTime = Date(timeIntervalSince1970: triggerTimestamp / 1000.0)
                let attributes = AlarmActivityAttributes(
                    alarmId: alarmId,
                    alarmType: alarmType,
                    title: title,
                    triggerTime: triggerTime
                )
                let state = AlarmActivityAttributes.ContentState(state: initialState ?? "countdown", remainingSeconds: nil)

                do {
                    let activity = try Activity.request(
                        attributes: attributes,
                        content: .init(state: state, staleDate: triggerTime),
                        pushType: nil
                    )
                    promise.resolve(activity.id)
                } catch {
                    promise.reject("LIVE_ACTIVITY_ERROR", error.localizedDescription)
                }
            } else {
                promise.resolve(nil)
            }
        }

        AsyncFunction("updateLiveActivity") { (activityId: String, state: String, promise: Promise) in
            if #available(iOS 16.2, *) {
                Task {
                    let contentState = AlarmActivityAttributes.ContentState(state: state, remainingSeconds: nil)
                    if let activity = self.findActivity(id: activityId) {
                        await activity.update(using: contentState)
                        promise.resolve(true)
                    } else {
                        promise.resolve(false)
                    }
                }
            } else {
                promise.resolve(false)
            }
        }

        AsyncFunction("endLiveActivity") { (activityId: String, promise: Promise) in
            if #available(iOS 16.2, *) {
                Task {
                    if let activity = self.findActivity(id: activityId) {
                        await activity.end(nil, dismissalPolicy: .immediate)
                        promise.resolve(true)
                    } else {
                        promise.resolve(false)
                    }
                }
            } else {
                promise.resolve(false)
            }
        }

        AsyncFunction("endAllLiveActivities") { (promise: Promise) in
            if #available(iOS 16.2, *) {
                Task {
                    for activity in Activity<AlarmActivityAttributes>.activities {
                        await activity.end(nil, dismissalPolicy: .immediate)
                    }
                    promise.resolve(true)
                }
            } else {
                promise.resolve(false)
            }
        }

        AsyncFunction("getPendingChallenge") { () -> [String: Any]? in
            return AlarmDatabase.shared.getPendingChallenge()
        }

        AsyncFunction("clearPendingChallenge") { (ownerId: String?) -> Bool in
            AlarmDatabase.shared.clearPendingChallenge(ownerId: ownerId)
        }

        AsyncFunction("clearCompletedChallenges") { () -> Bool in
            AlarmDatabase.shared.clearAllCompleted()
        }

        AsyncFunction("cancelAllBackups") { (promise: Promise) in
            #if canImport(AlarmKit)
            if #available(iOS 26.1, *) {
                Task {
                    AlarmObserver.invalidateInFlightBackup()
                    let backups = AlarmDatabase.shared.getBackupAlarmIds()
                    var cancelledCount = 0
                    for id in backups {
                        if let uuid = UUID(uuidString: id) {
                            do {
                                try AlarmObserver.removeOwnAlarm(uuid)
                                cancelledCount += 1
                            } catch {
                                PersistentLog.shared.alarm("Failed to cancel backup \(id.prefix(8)): \(PersistentLog.errorCode(error))")
                            }
                        }
                    }
                    AlarmDatabase.shared.deleteAllBackups()
                    AlarmDatabase.shared.clearBypassState()

                    let center = UNUserNotificationCenter.current()
                    center.removePendingNotificationRequests(withIdentifiers: AlarmObserver.bypassNotificationIds)
                    PersistentLog.shared.alarm("Cancelled \(cancelledCount) backups, cleared bypass + notifications")

                    promise.resolve(cancelledCount)
                }
                return
            }
            #endif
            promise.resolve(0)
        }

        AsyncFunction("startAlarmSound") { (soundName: String) -> Bool in
            AlarmAudioManager.shared.startAlarmSound(soundName: soundName)
        }

        AsyncFunction("stopAlarmSound") { () -> Bool in
            AlarmAudioManager.shared.stopAlarmSound()
            return true
        }

        Function("isAlarmSoundPlaying") { () -> Bool in
            return AlarmAudioManager.shared.isCurrentlyPlaying()
        }

        Function("setAlarmCopy") { (copy: [String: String]) -> Bool in
            AlarmCopy.save(copy)
            return true
        }

        Function("stopAlarmVibration") { () -> Bool in
            AlarmAudioManager.shared.stopContinuousVibration()
            return true
        }

        // The pattern is Android's; iOS has one system vibration.
        Function("startAlarmVibration") { (_: String) -> Bool in
            AlarmAudioManager.shared.startContinuousVibration()
            return true
        }

        Function("stopAllAlarmEffects") { () -> Bool in
            AlarmAudioManager.shared.stopAll()
            AlarmObserver.endBackgroundTask()
            return true
        }

        Function("setAlarmVolume") { (volume: Float) -> Bool in
            AlarmAudioManager.shared.setVolume(volume)
            return true
        }

        Function("getAlarmVolume") { () -> Float in
            return AlarmAudioManager.shared.getVolume()
        }

        AsyncFunction("getNativeLogs") { () -> [[String: String]] in
            if #available(iOS 15.0, *) {
                return exportNativeLogs()
            }
            return [["error": "Requires iOS 15+"]]
        }

        Function("getPersistentLog") { () -> String in
            return PersistentLog.shared.read()
        }

        Function("clearPersistentLog") { () -> Bool in
            PersistentLog.shared.clear()
            return true
        }

        Function("getNextAlarmTime") { () -> Double? in
            guard let nextTime = AlarmDatabase.shared.getNextAlarmTime() else {
                return nil
            }
            return nextTime.timeIntervalSince1970 * 1000
        }

        AsyncFunction("getAlarmSettings") { (alarmType: String) -> [String: Any] in
            return self.getAlarmSettings(alarmType)
        }

        AsyncFunction("setAlarmSettings") { (alarmType: String, settings: [String: Any]) -> Bool in
            self.saveAlarmSettings(alarmType, settings: settings)
            return true
        }

        Function("saveSystemVolume") { () -> Bool in
            AlarmAudioManager.shared.saveSystemVolume()
            return true
        }

        Function("restoreSystemVolume") { () -> Bool in
            AlarmAudioManager.shared.restoreSystemVolume()
            return true
        }

        AsyncFunction("getSystemAlarmSounds") { () -> [[String: String]] in
            // Return list of bundled iOS alarm ringtones
            // These are m4a files in the ios/alarm_sounds directory, added to the Xcode project bundle
            let ringtones: [[String: String]] = [
                ["id": "iOS-Alarm", "name": "Alarm", "isSystem": "true"],
                ["id": "iOS-Radar", "name": "Radar", "isSystem": "true"],
                ["id": "iOS-Beacon", "name": "Beacon", "isSystem": "true"],
                ["id": "iOS-Ascending", "name": "Ascending", "isSystem": "true"],
                ["id": "iOS-Chimes", "name": "Chimes", "isSystem": "true"],
                ["id": "iOS-Marimba", "name": "Marimba", "isSystem": "true"],
                ["id": "iOS-Signal", "name": "Signal", "isSystem": "true"],
                ["id": "iOS-Presto", "name": "Presto", "isSystem": "true"],
                ["id": "iOS-Stargaze", "name": "Stargaze", "isSystem": "true"],
                ["id": "iOS-Uplift", "name": "Uplift", "isSystem": "true"],
                ["id": "iOS-Ripples", "name": "Ripples", "isSystem": "true"],
                ["id": "iOS-Sencha", "name": "Sencha", "isSystem": "true"],
                ["id": "iOS-Daybreak-EncoreInfinitum", "name": "Daybreak", "isSystem": "true"],
                ["id": "iOS-Radial-EncoreInfinitum", "name": "Radial", "isSystem": "true"],
                ["id": "iOS-Reflection-EncoreInfinitum", "name": "Reflection", "isSystem": "true"]
            ]
            return ringtones
        }

    }

    // MARK: - Private Helpers

    // Reads the current AlarmKit authorization without prompting; requestAuthorization
    // is the only path that may present the system consent dialog.
    private func readAuthorizationStatus(promise: Promise) {
        #if canImport(AlarmKit)
        if #available(iOS 26.1, *) {
            switch AlarmManager.shared.authorizationState {
            case .authorized:
                promise.resolve("authorized")
            case .denied:
                promise.resolve("denied")
            case .notDetermined:
                promise.resolve("notDetermined")
            @unknown default:
                promise.resolve("notDetermined")
            }
            return
        }
        #endif
        logAlarmKitUnsupported()
        promise.resolve("denied")
    }

    private func resolveAuthorizationStatus(promise: Promise) {
        #if canImport(AlarmKit)
        if #available(iOS 26.1, *) {
            Task {
                do {
                    let status = try await AlarmManager.shared.requestAuthorization()
                    switch status {
                    case .authorized:
                        promise.resolve("authorized")
                    case .denied:
                        promise.resolve("denied")
                    case .notDetermined:
                        promise.resolve("notDetermined")
                    @unknown default:
                        promise.resolve("notDetermined")
                    }
                } catch {
                    PersistentLog.shared.alarm("Authorization request failed: \(PersistentLog.errorCode(error))")
                    promise.resolve("denied")
                }
            }
            return
        }
        #endif
        logAlarmKitUnsupported()
        promise.resolve("denied")
    }

    @available(iOS 16.2, *)
    private func findActivity(id: String) -> Activity<AlarmActivityAttributes>? {
        return Activity<AlarmActivityAttributes>.activities.first { $0.id == id }
    }

    // MARK: - Alarm Settings (UserDefaults)

    private func getAlarmSettings(_ alarmType: String) -> [String: Any] {
        let key = "alarm_settings_\(alarmType)"
        if let saved = UserDefaults.standard.dictionary(forKey: key) {
            return saved
        }
        return [
            "enabled": false,
            "sound": "beep",
            "volume": 1.0,
            "challengeType": "tap",
            "challengeDifficulty": "easy",
            "challengeCount": 1,
            "gentleWakeUpEnabled": false,
            "gentleWakeUpDuration": 3,
            "vibrationEnabled": true,
            "vibrationPattern": "default",
            "snoozeEnabled": true,
            "snoozeMaxCount": 3,
            "snoozeDuration": 5
        ]
    }

    // AlarmKit matches an alert sound by file name in the app bundle, while the stored
    // setting holds an extension-less base name. Returns nil when no bundled file
    // matches, which leaves the system default alert sound in place.
    private func alarmSoundFileName(for alarmType: String) -> String? {
        let name = getAlarmSettings(alarmType)["sound"] as? String ?? ""
        guard let file = AlarmSoundResolver.fileName(named: name) else {
            // The name is left out: a custom sound is named after the user's own file.
            PersistentLog.shared.alarm("No bundled file for the \(alarmType) alarm sound, system default used")
            return nil
        }
        return file
    }

    private func saveAlarmSettings(_ alarmType: String, settings: [String: Any]) {
        let key = "alarm_settings_\(alarmType)"
        var current = getAlarmSettings(alarmType)
        for (k, v) in settings {
            current[k] = v
        }
        UserDefaults.standard.set(current, forKey: key)
    }
}

#if canImport(AlarmKit)
@available(iOS 26.1, *)
public struct NedaaAlarmMetadata: AlarmMetadata {
    public init() {}
}
#endif
