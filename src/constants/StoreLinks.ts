import { ANDROID_PACKAGE_ID } from "@/constants/App";

export const STORE_LINKS = {
  ios: "https://apps.apple.com/app/nedaa/id6740703900",
  iosReview: "https://apps.apple.com/app/nedaa/id6740703900?action=write-review",
  android: `market://details?id=${ANDROID_PACKAGE_ID}`,
  androidFallback: `https://play.google.com/store/apps/details?id=${ANDROID_PACKAGE_ID}`,
  share: "https://nedaa.dev/download",
} as const;
