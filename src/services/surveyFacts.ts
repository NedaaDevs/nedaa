import * as Application from "expo-application";
import * as Device from "expo-device";
import { Platform } from "react-native";

import { ANDROID_VARIANT, type AndroidVariant } from "@/constants/AndroidVariant";
import { SURVEY_STORE, type SurveyStore } from "@/constants/FeedbackPrompts";
import { FIRST_VERSION_ORIGIN, RECORDING_SINCE_MAJOR } from "@/constants/FirstVersion";
import { PlatformType, type PlatformTypeValue } from "@/enums/app";
import i18n from "@/localization/i18n";
import { getMajorHistory, getStartDates } from "@/services/firstVersion";
import { androidVariant } from "@/utils/androidVariant";
import {
  buildOf,
  languageOf,
  majorOf,
  monthOf,
  weekOf,
  type SurveyFacts,
} from "@/utils/surveyPayload";

const UNKNOWN_VERSION = "0";

export const surveyPlatform = (): PlatformTypeValue =>
  Platform.OS === PlatformType.IOS ? PlatformType.IOS : PlatformType.ANDROID;

// The build's variant names the store; the installer is not read.
const STORE_BY_VARIANT: Readonly<Record<AndroidVariant, SurveyStore>> = {
  [ANDROID_VARIANT.GMS]: SURVEY_STORE.PLAY,
  [ANDROID_VARIANT.HMS]: SURVEY_STORE.APPGALLERY,
  [ANDROID_VARIANT.FOSS]: SURVEY_STORE.FOSS,
};

const store = (): SurveyStore => {
  const variant = androidVariant();
  return variant ? STORE_BY_VARIANT[variant] : SURVEY_STORE.APP_STORE;
};

/** The phone facts sent with answers, read and rounded at `now`. */
export const readSurveyFacts = (now: number): SurveyFacts => {
  const platform = surveyPlatform();
  const history = getMajorHistory(RECORDING_SINCE_MAJOR);
  const dates = getStartDates();
  const upgraded = history?.origin === FIRST_VERSION_ORIGIN.UPGRADE;
  const installedAt = upgraded ? (dates?.estimatedStart?.estimatedAt ?? null) : dates?.recordedAt;
  return {
    platform,
    store: store(),
    maker: Device.manufacturer || undefined,
    model: Device.modelName || undefined,
    osMajor: majorOf(Device.osVersion ?? String(Platform.Version)),
    appVersion: Application.nativeApplicationVersion ?? UNKNOWN_VERSION,
    appBuild: buildOf(Application.nativeBuildVersion),
    language: languageOf(i18n.language),
    upgradeWeek: upgraded ? weekOf(history.since) : undefined,
    installMonth: monthOf(installedAt ?? null, now),
  };
};
