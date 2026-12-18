import { MEASURED_RECITATION, type MeasuredRecitation } from "@/enums/readAlong";

// How far each recitation's word timings run ahead of its audio, in audio ms.
// At the pauses inside an ayah the next word's start lies this far inside the
// silence, before the reciter's voice resumes (median over sampled surahs).
export const TIMINGS_AHEAD_OF_AUDIO_MS: Readonly<Record<MeasuredRecitation, number>> = {
  [MEASURED_RECITATION.MINSHAWI_MURATTAL]: 250,
  [MEASURED_RECITATION.MAHER_MURATTAL]: 160,
};

// A recitation without a measurement uses its timings as published.
const UNMEASURED_TIMINGS_AHEAD_MS = 0;

const isMeasured = (recitationId: string): recitationId is MeasuredRecitation =>
  Object.hasOwn(TIMINGS_AHEAD_OF_AUDIO_MS, recitationId);

export const timingsAheadOfAudioMs = (recitationId: string): number =>
  isMeasured(recitationId) ? TIMINGS_AHEAD_OF_AUDIO_MS[recitationId] : UNMEASURED_TIMINGS_AHEAD_MS;
