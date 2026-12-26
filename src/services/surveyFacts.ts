import * as Application from "expo-application";
import * as Device from "expo-device";
import { Platform } from "react-native";

import { usesHmsLocation } from "@/adapters/location";
import { SURVEY_STORE, type SurveyStore } from "@/constants/FeedbackPrompts";
import { FIRST_VERSION_ORIGIN, RECORDING_SINCE_MAJOR } from "@/constants/FirstVersion";
import { PlatformType, type PlatformTypeValue } from "@/enums/app";
import i18n from "@/localization/i18n";
import { getMajorHistory, getStartDates } from "@/services/firstVersion";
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

// A phone on Huawei services counts as AppGallery; the installer is not read.
const store = (platform: PlatformTypeValue): SurveyStore => {
  if (platform === PlatformType.IOS) return SURVEY_STORE.APP_STORE;
  return usesHmsLocation() ? SURVEY_STORE.APPGALLERY : SURVEY_STORE.PLAY;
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
    store: store(platform),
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
