import { ALLOWED_DEX_STRINGS, BANNED_MARKERS, readDexStrings } from "./hms-artifact-markers.ts";

/** Google markers, plus the Huawei and install-referrer ones a foss build also bans. */
export const FOSS_BANNED_MARKERS = [
  ...BANNED_MARKERS,
  "com.google.mlkit",
  "com/google/mlkit",
  "com.huawei",
  "com/huawei",
  "com.android.installreferrer",
  "com/android/installreferrer",
  // The install-referrer client binds this service; minifying keeps the name.
  "com.google.android.finsky",
  "com/google/android/finsky",
] as const;

/** Library files an archive must not hold, matched against entry names. */
export const FOSS_BANNED_ENTRY_NAMES = [
  "play-services",
  "firebase",
  "agconnect",
  "huawei",
  "installreferrer",
] as const;

/** Dotted names of apps on a Huawei phone that the code opens; no class. */
export const FOSS_ALLOWED_NAMES = [
  // expo-alarm opens the phone's own battery and auto-start screens.
  "com.huawei.systemmanager",
] as const;

// expo-application names these classes; the foss build links none of them.
export const FOSS_ALLOWED_DEX_STRINGS: ReadonlySet<string> = new Set([
  ...ALLOWED_DEX_STRINGS,
  "Lcom/android/installreferrer/api/InstallReferrerClient;",
  "Lcom/android/installreferrer/api/InstallReferrerClient$Builder;",
  "Lcom/android/installreferrer/api/InstallReferrerStateListener;",
]);

const withoutAllowedNames = (text: string): string =>
  FOSS_ALLOWED_NAMES.reduce((rest, name) => rest.replaceAll(name, ""), text);

const markersIn = (text: string): string[] => {
  const rest = withoutAllowedNames(text);
  return FOSS_BANNED_MARKERS.filter((marker) => rest.includes(marker));
};

export const findFossDexViolations = (dex: Uint8Array): string[] => [
  ...new Set(
    readDexStrings(dex)
      .filter((value) => !FOSS_ALLOWED_DEX_STRINGS.has(value))
      .flatMap(markersIn)
  ),
];

const utf16 = new TextDecoder("utf-16le");

// An APK's binary manifest stores strings as UTF-8 or UTF-16, and a UTF-16
// string starts at an even or an odd byte, so all three are read.
export const findFossRawViolations = (content: Uint8Array): string[] => [
  ...new Set([
    ...markersIn(new TextDecoder("latin1").decode(content)),
    ...markersIn(utf16.decode(content)),
    ...markersIn(utf16.decode(content.subarray(1))),
  ]),
];

export const findFossEntryViolations = (entries: readonly string[]): string[] =>
  entries.filter((entry) => {
    const name = entry.toLowerCase();
    return (
      FOSS_BANNED_ENTRY_NAMES.some((banned) => name.includes(banned)) || markersIn(entry).length > 0
    );
  });
