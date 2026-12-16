export const appGroupId = "group.dev.nedaa.app";

/** The scheme of every link that opens the app, the same on iOS and Android. */
export const APP_SCHEME = "dev.nedaa.app";

/** Opens the app from widgets that older builds placed; no new link uses it. */
export const RETIRED_APP_SCHEME = "myapp";

/** The scheme Expo gives a development build's launcher: `exp+` and the slug. */
export const DEV_LAUNCHER_SCHEME = "exp+nedaa";

/** The app's name in Latin letters, for identifiers shown the same in every language. */
export const APP_NAME_LATIN = "Nedaa";

/** The iOS URL that opens this app's page in Settings. */
export const IOS_APP_SETTINGS_URL = "app-settings:";

/** The Android package id, used when the runtime cannot report one. */
export const ANDROID_PACKAGE_ID = "dev.nedaa.android";

/** An Android app's bundled drawable, addressed by package and name. */
export const ANDROID_RESOURCE = { SCHEME: "android.resource://", DRAWABLE: "drawable" } as const;

/** The Android intent action that opens this app's notification settings. */
export const ANDROID_APP_NOTIFICATION_SETTINGS_ACTION =
  "android.settings.APP_NOTIFICATION_SETTINGS";

/** The extra key carrying the package id for that intent. */
export const ANDROID_EXTRA_APP_PACKAGE = "android.provider.extra.APP_PACKAGE";
