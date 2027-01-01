# Architecture

A one-page map of the codebase: where each kind of code lives, how the pieces connect, and where a new feature goes. Setup is in [`docs/DEV-README.md`](docs/DEV-README.md), the code conventions in [`docs/CODE_RULES.md`](docs/CODE_RULES.md), and a longer inventory of what exists in [`docs/agent-context/nedaa-technical.md`](docs/agent-context/nedaa-technical.md).

## The stack in one line

Expo and React Native (New Architecture), React with the React Compiler, TypeScript in strict mode, Tamagui for UI, Zustand for state, Expo Router for navigation, expo-sqlite for local data, i18next for text. `package.json` has the versions.

## `src/`

| Folder                                | What lives there                                                                                                                                                                               |
| ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `app/`                                | Screens, one file per route (Expo Router). `(tabs)/` is the tab bar; `settings/` and `umrah/` are nested stacks. A route file composes components and hooks; it holds little logic of its own. |
| `components/`                         | Feature components, one folder per feature (`athkar/`, `alarm/`, `today/`, `quran/`...).                                                                                                       |
| `components/ui/`                      | The design system: the primitives every screen builds from. See below.                                                                                                                         |
| `stores/`                             | Zustand stores, one per domain (`prayerTimes.ts`, `alarm.ts`, `preferences.ts`...).                                                                                                            |
| `services/`                           | Business logic and data access: the SQLite databases (`*-db.ts`), downloads, audio, the widget bridge.                                                                                         |
| `hooks/`                              | Custom hooks, one per file, named `useX.ts`.                                                                                                                                                   |
| `utils/`                              | Pure functions. No React, no stores.                                                                                                                                                           |
| `constants/`                          | Named values the code branches on, stores or looks up, one file per domain (`Prayer.ts`, `Alarm.ts`...).                                                                                       |
| `enums/`                              | Shared enum-likes: `const X = {...} as const` objects with their unions (older ones are TypeScript `enum`s).                                                                                   |
| `types/`                              | Shared TypeScript types.                                                                                                                                                                       |
| `adapters/`                           | Code that picks between a Google (GMS) and a Huawei (HMS) implementation. `adapters/location.ts` is the pattern.                                                                               |
| `localization/`                       | i18next setup and the locale files in `locales/`.                                                                                                                                              |
| `tasks/` `contexts/` `config/` `api/` | Background tasks, React contexts, app config, API clients.                                                                                                                                     |
| `test-helpers/`                       | Shared helpers for tests.                                                                                                                                                                      |

Tests live in a `__tests__/` folder next to the code they test. `src/__tests__/` holds checks that cover the whole repo.

## Constants and enums

Values the code checks or stores (prayer ids, storage keys) are named constants: `src/constants/` for one feature's values, `src/enums/` for shared ones. Text the user reads lives in the locale files instead. [`docs/CODE_RULES.md`](docs/CODE_RULES.md#names-instead-of-strings) shows the pattern.

## Stores

One Zustand store per domain. A store that survives a restart uses Zustand's `persist` middleware (see `stores/preferences.ts`). Components read stores through selectors or a hook in `hooks/`.

## UI primitives: `src/components/ui/`

Every screen is built from these: `button`, `card`, `list-row`, `list-group`, `section`, `switch`, `sheet-chrome`, `modal`, `actionsheet`, `screen-header`, `screen-content`, `state-panel`, `text`, `icon`, `toast` and about sixty more. Each folder exports one component and owns its accessibility and sizing.

A value shown on more than one screen (a countdown, a prayer card, a time) is drawn by one component everywhere it appears.

Tokens and themes are in `tamagui.config.ts`. `bunx tamagui generate-prompt` writes `tamagui-prompt.md`, a readable list of every token, theme and media query.

## Native code

| Path                                                   | What it is                                                                     |
| ------------------------------------------------------ | ------------------------------------------------------------------------------ |
| `modules/expo-alarm`                                   | Alarms: AlarmKit on iOS 26+, a native alarm service on Android.                |
| `modules/expo-widget`                                  | Tells iOS WidgetKit to reload its timelines.                                   |
| `modules/expo-widgets`                                 | Asks the Android launcher to pin a widget.                                     |
| `ios/NedaaWidget/`                                     | The iOS widgets, in SwiftUI. Their strings are in `ios/Localizable.xcstrings`. |
| `android/app/src/main/java/dev/nedaa/android/widgets/` | The Android widgets, in Glance.                                                |
| `modules/expo-orientation`                             | Compass heading for Qibla.                                                     |
| `modules/expo-diagnostics`                             | Reads OS crash, hang and memory reports.                                       |
| `modules/expo-custom-notification-sound`               | Custom notification sounds.                                                    |
| `modules/expo-hms-location`                            | Huawei location, used by the HMS Android build.                                |
| `modules/expo-local-notifications`                     | The notifications fork with no push service, for HMS and FOSS builds.          |
| `modules/expo-store-compat`                            | App integrity and store review as unavailable, for HMS and FOSS.               |
| `modules/expo-foss-platform`                           | Location and install source for the FOSS Android build.                        |
| `plugins/`                                             | Custom Expo config plugins.                                                    |

Local modules link automatically through their own `expo-module.config.json`. Code inside `modules/` doesn't import app code with `@/`.

`ios/` and `android/` are committed and hold hand-written code (the widget target, alarm intent handling). `expo prebuild` would delete that code, so the project never runs it. A native dependency change is followed by `pod install` in `ios/`.

Android ships three builds. `BUILD_VARIANT=gms` (the default) uses Google services; `BUILD_VARIANT=hms` swaps in `expo-hms-location`, `expo-local-notifications` and `expo-store-compat` for Huawei phones; `BUILD_VARIANT=foss` links the last two with `expo-foss-platform` and no Google or Huawei library. A Google dependency sits behind an adapter or module boundary; anywhere else it breaks the HMS and FOSS builds. `bun run verify:android` checks all three.

## Localization

The app ships in English, Arabic, Malay and Urdu, with full right-to-left layout. Every string a user reads goes through `t("key")`.

- `src/localization/locales/en.json` is the source; `ar.json` is also written by hand.
- `ms.json` and `ur.json` come from [Crowdin](https://crowdin.com/project/nedaa-v2) and are overwritten on every sync. New keys go into `en.json` and `ar.json` only.
- Screen-reader labels use keys under `a11y.*`.

## Where a new feature goes

A screen called "Example" would be spread across:

1. **Route:** `src/app/example.tsx`, or a file inside `src/app/settings/` if it is a settings page.
2. **Components:** `src/components/example/`, built from `src/components/ui/` primitives.
3. **Names:** `src/constants/Example.ts` for its ids, keys and limits.
4. **State:** a new `src/stores/example.ts` only if no existing store owns this domain.
5. **Logic:** pure functions in `src/utils/`, data access in `src/services/`, hooks in `src/hooks/`.
6. **Text:** keys in `en.json` and `ar.json`, including `a11y.*` labels.
7. **Tests:** `__tests__/` next to each file that holds logic.
