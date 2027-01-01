import { Platform } from "react-native";

import { ANDROID_VARIANT, type AndroidVariant } from "@/constants/AndroidVariant";
import { SURVEY_STORE, type SurveyStore } from "@/constants/FeedbackPrompts";
import { PlatformType, type PlatformTypeValue } from "@/enums/app";

type Linked = { hms: boolean; platform: boolean };

const load = (os: PlatformTypeValue, { hms, platform }: Linked) => {
  jest.resetModules();
  jest.replaceProperty(Platform, "OS", os);
  jest.doMock("expo-hms-location", () => ({ ExpoHmsLocationModule: { isAvailable: hms } }));
  jest.doMock("expo-foss-platform", () => ({
    ExpoPlatformLocationModule: { isAvailable: platform },
  }));
  return {
    variant: jest.requireActual<typeof import("@/utils/androidVariant")>("@/utils/androidVariant"),
    adapter: jest.requireActual<typeof import("@/adapters/location")>("@/adapters/location"),
  };
};

const BUILDS: readonly [PlatformTypeValue, Linked, AndroidVariant | null][] = [
  [PlatformType.ANDROID, { hms: false, platform: false }, ANDROID_VARIANT.GMS],
  [PlatformType.ANDROID, { hms: true, platform: false }, ANDROID_VARIANT.HMS],
  [PlatformType.ANDROID, { hms: false, platform: true }, ANDROID_VARIANT.FOSS],
  [PlatformType.IOS, { hms: false, platform: false }, null],
];

afterEach(() => {
  jest.restoreAllMocks();
  jest.dontMock("expo-hms-location");
  jest.dontMock("expo-foss-platform");
});

describe("androidVariant", () => {
  it.each(BUILDS)("reads %s with %j as %s", (os, linked, expected) => {
    const { variant } = load(os, linked);
    expect(variant.androidVariant()).toBe(expected);
    expect(variant.isFossBuild()).toBe(expected === ANDROID_VARIANT.FOSS);
  });

  // The variant and the adapter read the same two modules and must name one provider.
  it.each(BUILDS)("agrees with the location adapter on %s with %j", (os, linked, expected) => {
    const { adapter } = load(os, linked);
    expect(adapter.usesHmsLocation()).toBe(expected === ANDROID_VARIANT.HMS);
    expect(adapter.usesPlatformLocation()).toBe(expected === ANDROID_VARIANT.FOSS);
  });
});

describe("survey store", () => {
  it.each<[PlatformTypeValue, Linked, SurveyStore]>([
    [PlatformType.ANDROID, { hms: false, platform: false }, SURVEY_STORE.PLAY],
    [PlatformType.ANDROID, { hms: true, platform: false }, SURVEY_STORE.APPGALLERY],
    [PlatformType.ANDROID, { hms: false, platform: true }, SURVEY_STORE.FOSS],
    [PlatformType.IOS, { hms: false, platform: false }, SURVEY_STORE.APP_STORE],
  ])("names the store of %s with %j", (os, linked, store) => {
    load(os, linked);
    const { readSurveyFacts } =
      jest.requireActual<typeof import("@/services/surveyFacts")>("@/services/surveyFacts");
    expect(readSurveyFacts(Date.now()).store).toBe(store);
  });
});
