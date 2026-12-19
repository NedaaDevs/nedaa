[![Crowdin](https://badges.crowdin.net/nedaa-v2/localized.svg)](https://crowdin.com/project/nedaa-v2)
[![Code Quality Checks](https://github.com/NedaaDevs/nedaa/actions/workflows/code-quality.yml/badge.svg)](https://github.com/NedaaDevs/nedaa/actions/workflows/code-quality.yml)
[![Android Release Check](https://github.com/NedaaDevs/nedaa/actions/workflows/android-release-check.yml/badge.svg?event=schedule)](https://github.com/NedaaDevs/nedaa/actions/workflows/android-release-check.yml)

<h1 align="center"> Nedaa | نِداء </h1> <br>

<p align="center">
  <a href="https://nedaa.dev" target="_blank">
   <picture>
      <source media="(prefers-color-scheme: dark)" srcset="./assets/images/ios-dark.png">
      <source media="(prefers-color-scheme: light)" srcset="./assets/images/ios-light.png">
      <img alt="Nedaa" title="Nedaa" src="./assets/images/ios-light.png" width="200">
   </picture>
  </a>
</p>

<p align="center">
  Prayer times, Athkar, Qibla, and reliable alarms for iOS and Android.<br/>
  Free, no ads, no tracking, no accounts.
</p>

<p align="center">
  <a href="https://apps.apple.com/app/id6740703900">App Store</a>
  &nbsp;·&nbsp;
  <a href="https://play.google.com/store/apps/details?id=dev.nedaa.android">Google Play</a>
  &nbsp;·&nbsp;
  <a href="https://appgallery.huawei.com/app/C114573733">AppGallery</a>
  &nbsp;·&nbsp;
  <a href="https://nedaa.dev">nedaa.dev</a>
</p>

<p align="center">
  <img src="./fastlane/screenshots/ios/en-US/01-prayer-times-iphone-6.3.png" alt="Today: the next prayer, its countdown and the five prayer times" width="250">
  <img src="./fastlane/screenshots/ios/en-US/03-quran-page-iphone-6.3.png" alt="A page of the Madinah Mushaf in the Quran reader" width="250">
  <img src="./fastlane/screenshots/ios/en-US/04-reliable-alarms-iphone-6.3.png" alt="The Fajr alarm with its wake-up task and snooze" width="250">
</p>

## What it does

Nedaa tells you when to pray, wherever you are, and reminds you the way you want to be reminded. It's free, with no ads and no tracking, and there's no account to make.

Available for iOS and Android, including Huawei devices without Google services.

## Features

- Prayer times anywhere in the world, with 23 calculation methods so you can match your local mosque.
- Notifications for each prayer, with your own Athan sound, pre-prayer warnings, and Iqama reminders. All of it is set per prayer.
- A Fajr alarm that behaves like a real alarm instead of a notification, with an optional wake-up challenge.
- Home screen and lock screen widgets, including Suhoor and Iftar widgets during Ramadan.
- Morning and evening Athkar with audio, and you can add your own.
- A Mushaf reader with recitation audio, in your choice of edition or as plain text, with search, bookmarks, highlights, and word-by-word read-along.
- Qibla compass.
- Hijri date, and a Hijri to Gregorian converter.
- Qada tracker for missed Ramadan fasts.
- A step-by-step Umrah guide.
- Countdowns to Ramadan, both Eids, Arafah, Ashura, and the Hijri new year.
- Arabic, English, Malay, and Urdu, with full RTL. [Want to see the app in your language?](#translation)
- Works offline once your prayer times are synced.

## Built with

Expo and React Native, TypeScript, Tamagui for the UI, Zustand for state, and SQLite for local storage. The alarms, compass, and widgets are native modules under `modules/`.

Setup instructions are in the [Developer Guide](./docs/DEV-README.md).
The accessibility rules the app holds, and the test that checks each, are in [Accessibility](./docs/accessibility.md).

## Permissions

Android counts every permission an app declares, including the ones libraries merge in, so the number on the store page looks larger than it is. Here is what each one is actually for, and where in the code it is used.

### Android

| Permission                                                                         | Used for                                                                                                                                                                                                                                                                                                      | Where                                                                                                                                                   |
| ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ACCESS_COARSE_LOCATION`, `ACCESS_FINE_LOCATION`                                   | Two separate uses, both only while the app is open. Prayer times take a **low-accuracy**, city-level fix. The Qibla compass asks for one **precise** fix, and only after you pick Qibla mode — it is kept on your device, reused offline, and dropped after a day. Compass-only mode never requests location. | [`src/utils/location.ts`](src/utils/location.ts), [`src/hooks/useCompassLocation.ts`](src/hooks/useCompassLocation.ts)                                  |
| `INTERNET`                                                                         | Fetching prayer times, downloading Quran content, sending feedback you choose to send.                                                                                                                                                                                                                        | [`src/services/api.ts`](src/services/api.ts)                                                                                                            |
| `SCHEDULE_EXACT_ALARM`, `USE_EXACT_ALARM`                                          | Firing the Athan and alarms at the exact minute. Android defers inexact alarms, which is no good for Fajr.                                                                                                                                                                                                    | [`modules/expo-alarm/android/.../AlarmScheduler.kt`](modules/expo-alarm/android/src/main/java/expo/modules/alarm/AlarmScheduler.kt)                     |
| `POST_NOTIFICATIONS`                                                               | Showing prayer notifications and reminders. Android 13 and later asks you first.                                                                                                                                                                                                                              | [`src/utils/notifications.ts`](src/utils/notifications.ts)                                                                                              |
| `RECEIVE_BOOT_COMPLETED`                                                           | Re-scheduling your alarms after the phone restarts. Without it they'd silently stop.                                                                                                                                                                                                                          | [`modules/expo-alarm/android/.../BootReceiver.kt`](modules/expo-alarm/android/src/main/java/expo/modules/alarm/BootReceiver.kt)                         |
| `SYSTEM_ALERT_WINDOW`                                                              | Showing the alarm screen over the lock screen when it goes off.                                                                                                                                                                                                                                               | [`android/.../MainActivity.kt`](android/app/src/main/java/dev/nedaa/android/MainActivity.kt)                                                            |
| `USE_FULL_SCREEN_INTENT`                                                           | Opening the alarm screen full screen when an alarm goes off on a locked phone.                                                                                                                                                                                                                                | [`modules/expo-alarm/android/.../AlarmNotificationManager.kt`](modules/expo-alarm/android/src/main/java/expo/modules/alarm/AlarmNotificationManager.kt) |
| `WAKE_LOCK`                                                                        | Keeping the phone awake for the few minutes the Athan plays.                                                                                                                                                                                                                                                  | [`modules/expo-alarm/android/.../AthanService.kt`](modules/expo-alarm/android/src/main/java/expo/modules/alarm/AthanService.kt)                         |
| `REQUEST_IGNORE_BATTERY_OPTIMIZATIONS`                                             | Optional, and you're asked before it's used. It tells Android not to hold back your alarms while the phone is idle.                                                                                                                                                                                           | [`modules/expo-alarm/android/.../ExpoAlarmModule.kt`](modules/expo-alarm/android/src/main/java/expo/modules/alarm/ExpoAlarmModule.kt)                   |
| `READ_MEDIA_AUDIO`, `READ_EXTERNAL_STORAGE`, `WRITE_EXTERNAL_STORAGE`              | Letting you use your own audio file as an Athan sound. Only the file you pick is read.                                                                                                                                                                                                                        | [`src/utils/customSoundManager.ts`](src/utils/customSoundManager.ts)                                                                                    |
| `MODIFY_AUDIO_SETTINGS`, `FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_MEDIA_PLAYBACK` | Playing Athkar and Quran recitation, and keeping the lock screen controls working while playback continues in the background.                                                                                                                                                                                 | [`src/services/audio/audioEngine.ts`](src/services/audio/audioEngine.ts)                                                                                |
| `VIBRATE`                                                                          | Haptics, and vibration on notifications and alarms.                                                                                                                                                                                                                                                           | [`src/hooks/useHaptic.ts`](src/hooks/useHaptic.ts)                                                                                                      |

Nedaa does not ask for the microphone, camera, contacts, or activity recognition. `RECORD_AUDIO`, `ACTIVITY_RECOGNITION`, `FOREGROUND_SERVICE_DATA_SYNC`, `ACCESS_WIFI_STATE`, and `CHANGE_WIFI_MULTICAST_STATE` are pulled in by libraries and stripped from the build on purpose — see the `tools:node="remove"` entries in [`AndroidManifest.xml`](android/app/src/main/AndroidManifest.xml) and `blockedPermissions` in [`app.json`](app.json).

### iOS

| Capability             | Used for                                                                                                                                                                                                   | Where                                                                                                                  |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Location, while in use | Prayer times at low accuracy, plus one precise fix for the Qibla compass if you opt into Qibla mode. The compass fix stays on device and is dropped after a day. There's no "always" prompt in normal use. | [`src/utils/location.ts`](src/utils/location.ts), [`src/hooks/useCompassLocation.ts`](src/hooks/useCompassLocation.ts) |
| Notifications          | Athan, pre-prayer warnings, Iqama reminders, and reading reminders.                                                                                                                                        | [`src/utils/notifications.ts`](src/utils/notifications.ts)                                                             |
| Background audio       | Athkar and Quran recitation keep playing when you leave the app, with lock screen controls.                                                                                                                | [`src/services/audio/audioEngine.ts`](src/services/audio/audioEngine.ts)                                               |
| Background refresh     | Topping up cached prayer times so they're there when you're offline.                                                                                                                                       | [`src/tasks/backgroundRefresh.ts`](src/tasks/backgroundRefresh.ts)                                                     |
| AlarmKit (iOS 26+)     | Real system alarms for Fajr and Jummah. On earlier iOS the alarm feature is turned off rather than faked.                                                                                                  | [`modules/expo-alarm`](modules/expo-alarm)                                                                             |
| Photos, add only       | Saving an ayah image with "Save Image" in the share sheet. Nedaa can add a photo to your library but cannot read it.                                                                                       | [`src/utils/shareCard.ts`](src/utils/shareCard.ts)                                                                     |

### Checking for yourself

On Android, [Exodus Privacy](https://reports.exodus-privacy.eu.org/en/reports/dev.nedaa.android/latest/) analyses the published APK and reports **no trackers**.

No equivalent exists for iOS — Apple encrypts app binaries, so nobody outside Apple can analyse them. What we can do instead is ship the declaration in the open: [`ios/nedaa/PrivacyInfo.xcprivacy`](ios/nedaa/PrivacyInfo.xcprivacy) lists no collected data types, no tracking domains, and `NSPrivacyTracking` set to false. Since the app is open source, you can read it, and the code behind it, rather than taking our word for it.

## Acknowledgements

Nedaa is built on the generous work of others:

**Qur'an**

- **Qur'an text** — [Tanzil.net](https://tanzil.net).
- **Mushaf layout & font** — [King Fahd Glorious Qur'an Printing Complex (KFGQPC)](https://qurancomplex.gov.sa) — UthmanicHafs font and page layout.
- **Mushaf page display** — [Quran.ws](https://quran.ws) engine, showing the pages of the KFGQPC Mushaf. The engine's code is under the [MIT License](https://github.com/quran-ws/quran-engine/blob/main/LICENSE), and the data Quran.ws adds is under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
- **Verse metadata & recitation timing** — [Qur'anic Universal Library (QUL)](https://qul.tarteel.ai) by Tarteel.
- **Recitation** — recitation audio from [QuranicAudio](https://quranicaudio.com) and [quran.com](https://quran.com), mirrored via QUL.

**Fonts**

- [IBM Plex Sans Arabic](https://github.com/IBM/plex) — SIL Open Font License 1.1.
- [Asap](https://fonts.google.com/specimen/Asap) — SIL Open Font License 1.1.

**Tools**

- [Crowdin](https://crowdin.com) — free access to their localization platform through their open source program.

## Feedback

If there is a feature you would like to see in the app, please let us know <a target="_blank" href="mailto: support@nedaa.dev">support@nedaa.dev</a>. We are always looking for ways to improve the app.
Also pull request are welcome.
<br/>
If you find any issue please [file an issue](https://github.com/nedaaDevs/nedaa/issues/new).

If you have any questions, feel free to reach us at <a target="_blank" href="mailto: support@nedaa.dev">support@nedaa.dev</a>

## Translation

If you would like to see the app in your language, you can contribute very easily by joining our [crowdin project](https://crowdin.com/project/nedaa-v2/invite?h=ab811dde9acfea7c0086a694e94f75ca2468850).

Select the language you want, and submit translations to the strings in the app.

If you don't see your language in the crowdin project, you can create a new ["discussion"](https://crowdin.com/project/nedaa-v2/discussions) in the crowdin project, and we will add the language for you.

### Maintaining translations

`en.json` is the source of truth and the only file developers edit by hand (Arabic, `ar.json`, is also hand-maintained by the team). The remaining locales are owned by Crowdin — never edit those files directly, they are overwritten on the next download.

The flow:

- Once new English strings land on `master`, Crowdin picks them up for translation on its own.
- Crowdin keeps a single PR open from its `l10n_master` branch. Merge it into `master` before each release (merge, don't delete the branch — Crowdin reuses it). Letting it sit lets the branch drift behind `master`.

A locale only becomes selectable when it's listed in `AppLocale` (`src/enums/app.ts`) — both the language picker and the device-default resolver derive from that enum. Keep a locale gated there until its Crowdin coverage is ship-ready.
