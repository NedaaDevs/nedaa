import { useProviderSettingsStore } from "@/stores/providerSettings";

/** Records what a fetch applied, as the app's fetch does: here, what it asked. */
export const recordApplied = () => {
  const asked = useProviderSettingsStore.getState().getCurrentSettings();
  useProviderSettingsStore.setState({ inEffect: asked ?? null });
};
