import { FOUR_STEP_ONBOARDING } from "@/constants/Onboarding";
import { usePreferencesStore } from "@/stores/preferences";
import { useQuranReaderStore } from "@/stores/quranReader";

// Whether a play or a Mushaf download may be counted: never with counting off,
// and not before the Quran's first opening has shown the line about it.
export const mayCountUsage = (): boolean =>
  usePreferencesStore.getState().shareUsageStats &&
  (!FOUR_STEP_ONBOARDING || useQuranReaderStore.getState().usageNoteSeen);
