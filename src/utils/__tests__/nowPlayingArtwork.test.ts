jest.mock("expo-application", () => ({
  applicationId: jest.requireActual("@/constants/App").ANDROID_PACKAGE_ID,
}));

/* eslint-disable import/first -- imports must follow jest.mock hoisting */
import { Platform } from "react-native";
import * as Application from "expo-application";

import { ANDROID_PACKAGE_ID } from "@/constants/App";
import { PlatformType } from "@/enums/app";
import { artworkUri } from "@/utils/nowPlayingArtwork";
/* eslint-enable import/first */

const OS = Platform.OS;
afterEach(() => {
  Platform.OS = OS;
  Object.assign(Application, { applicationId: ANDROID_PACKAGE_ID });
});

describe("artworkUri", () => {
  it("keeps a debug build's address from the dev server", () => {
    Platform.OS = PlatformType.ANDROID;
    const uri = "http://10.0.2.2:8081/assets/assets/images/icon.png?platform=android&hash=1";
    expect(artworkUri(uri)).toBe(uri);
  });

  it("points an Android release build's drawable name at the app's resources", () => {
    Platform.OS = PlatformType.ANDROID;
    expect(artworkUri("assets_images_icon")).toBe(
      `android.resource://${ANDROID_PACKAGE_ID}/drawable/assets_images_icon`
    );
  });

  it("names the package the phone reports", () => {
    Platform.OS = PlatformType.ANDROID;
    Object.assign(Application, { applicationId: `${ANDROID_PACKAGE_ID}.hms` });
    expect(artworkUri("assets_images_icon")).toBe(
      `android.resource://${ANDROID_PACKAGE_ID}.hms/drawable/assets_images_icon`
    );
  });

  it("keeps an iOS release build's file", () => {
    Platform.OS = PlatformType.IOS;
    const uri = "file:///var/containers/Bundle/Application/X/Nedaa.app/assets/images/icon.png";
    expect(artworkUri(uri)).toBe(uri);
  });

  it("has no artwork without an address", () => {
    expect(artworkUri(undefined)).toBeUndefined();
  });
});
