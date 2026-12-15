import { usePreferencesStore } from "@/stores/preferences";

export const useLargeReaderControls = () => usePreferencesStore((state) => state.largeControls);
