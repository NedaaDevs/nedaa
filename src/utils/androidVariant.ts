import { ExpoPlatformLocationModule } from "expo-foss-platform";
import { ExpoHmsLocationModule } from "expo-hms-location";
import { Platform } from "react-native";

import { ANDROID_VARIANT, type AndroidVariant } from "@/constants/AndroidVariant";
import { PlatformType } from "@/enums/app";

/** The Android build's variant, read from the location module it links; null off Android. */
export const androidVariant = (): AndroidVariant | null => {
  if (Platform.OS !== PlatformType.ANDROID) return null;
  if (ExpoHmsLocationModule.isAvailable) return ANDROID_VARIANT.HMS;
  return ExpoPlatformLocationModule.isAvailable ? ANDROID_VARIANT.FOSS : ANDROID_VARIANT.GMS;
};

export const isFossBuild = (): boolean => androidVariant() === ANDROID_VARIANT.FOSS;
