/** Who a release APK is for; the value ends its file name. */
export const RELEASE_STORE = {
  GOOGLE: "google",
  HUAWEI: "huawei",
  FOSS: "foss",
} as const;
export type ReleaseStore = (typeof RELEASE_STORE)[keyof typeof RELEASE_STORE];

export const CHECKSUMS_FILE = "checksums.txt";

const apkNameOf = (version: string, store: ReleaseStore): string => `nedaa-${version}-${store}.apk`;

export const apkNamesOf = (version: string): readonly string[] =>
  Object.values(RELEASE_STORE).map((store) => apkNameOf(version, store));
