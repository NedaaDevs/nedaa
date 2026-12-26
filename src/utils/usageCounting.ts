import { usePreferencesStore } from "@/stores/preferences";
import { useQuranReaderStore } from "@/stores/quranReader";

// Whether a play, a Mushaf download or a declined question may be counted: never
// with counting off, and not before onboarding has shown the line about it.
export const mayCountUsage = (): boolean =>
  usePreferencesStore.getState().shareUsageStats && useQuranReaderStore.getState().usageNoteSeen;
