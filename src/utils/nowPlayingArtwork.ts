import { Appearance, Image, Platform } from "react-native";
import * as Application from "expo-application";

import { ANDROID_PACKAGE_ID, ANDROID_RESOURCE } from "@/constants/App";
import { PlatformType } from "@/enums/app";

// An Android release build resolves a bundled image to a bare drawable name;
// the media session loads it only as an android.resource:// address.
export const artworkUri = (uri: string | undefined): string | undefined => {
  if (!uri || Platform.OS !== PlatformType.ANDROID || uri.includes(":")) return uri;
  const packageId = Application.applicationId ?? ANDROID_PACKAGE_ID;
  return `${ANDROID_RESOURCE.SCHEME}${packageId}/${ANDROID_RESOURCE.DRAWABLE}/${uri}`;
};

// The app icon as the media card's artwork; the dark scheme uses the
// dark-background variant.
export const resolveNowPlayingArtwork = (): string | undefined => {
  try {
    const isDark = Appearance.getColorScheme() === "dark";
    const source = isDark
      ? Image.resolveAssetSource(require("../../assets/images/ios-dark.png"))
      : Image.resolveAssetSource(require("../../assets/images/icon.png"));
    return artworkUri(source?.uri);
  } catch {
    return undefined;
  }
};
