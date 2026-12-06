import type { TFunction } from "i18next";

import { AUDIO_NORMAL_RATE } from "@/constants/AudioEngine";
import { AUDIO_RATE_WORD, type AudioRate } from "@/constants/AudioPlayer";
import { formatNumberToLocale } from "@/utils/number";

/** A speed as the app writes it: a number in the app's numerals. */
export const formatPlaybackSpeed = (rate: number, t: TFunction): string =>
  t("audioPlayer.speed.value", { rate: formatNumberToLocale(String(rate)) });

/** The word for how fast an offered speed is, such as Normal. */
export const playbackSpeedWord = (rate: AudioRate, t: TFunction): string =>
  t(AUDIO_RATE_WORD[rate]);

/** The speed setting's value: Normal until one is chosen, then the number. */
export const playbackSpeedValue = (rate: number, t: TFunction): string =>
  rate === AUDIO_NORMAL_RATE
    ? playbackSpeedWord(AUDIO_NORMAL_RATE, t)
    : formatPlaybackSpeed(rate, t);
