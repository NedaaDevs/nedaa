/** Which service stack an Android build links. */
export const ANDROID_VARIANT = {
  GMS: "gms",
  HMS: "hms",
  FOSS: "foss",
} as const;

export type AndroidVariant = (typeof ANDROID_VARIANT)[keyof typeof ANDROID_VARIANT];
