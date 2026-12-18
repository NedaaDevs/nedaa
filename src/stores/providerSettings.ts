import { withPersistReadLog } from "@/utils/persistRead";
import { PERSIST_STORE } from "@/constants/logEvents/persist";
import { create } from "zustand";
import Storage from "expo-sqlite/kv-store";
import { createJSONStorage, devtools, persist } from "zustand/middleware";

// Constants
import { PRAYER_TIME_PROVIDERS, ProviderKey } from "@/constants/providers";

// Types
import type { AladhanSettings } from "@/types/providers/aladhan";
import type { ApplyStep } from "@/services/applyProviderSettings";

// Utils
import { waitForHydration } from "@/utils/storeHydration";
import { AppLogger } from "@/utils/appLogger";

type ProviderSettings = AladhanSettings; // | SecondProviderSettings

/**
 * Provider settings mapped by provider Id
 */
interface AllProviderSettings {
  [providerId: string]: ProviderSettings | undefined;
}

interface ProviderSettingsState {
  currentProviderId: string;

  /** Applied settings by provider Id: what the fetched times were calculated with. */
  allSettings: AllProviderSettings;

  /** Unapplied edits to the current provider; null when there are none. Never persisted. */
  draft: ProviderSettings | null;

  isModified: boolean;
  isLoading: boolean;
  error: string | null;

  /**
   * Requests one forced refetch at next launch, for settings whose times may not
   * reflect them. Persisted so it survives a launch that fails or is killed early.
   */
  pendingReapply: boolean;

  /**
   * The settings the provider reported for the stored times, so a choice left to
   * it can be named. Null until a response carries them.
   */
  inEffect: ProviderSettings | null;

  /** True while an apply runs, on every screen that offers one. Never persisted. */
  applying: boolean;
  /** The running apply's step; null between steps and outside an apply. */
  applyStep: ApplyStep | null;
}

interface ProviderSettingsActions {
  /** The current provider's applied settings. */
  getCurrentSettings: <T = ProviderSettings>() => T | undefined;

  /** The current provider's settings as edited: the draft, else the applied ones. */
  getDraftSettings: () => ProviderSettings | undefined;

  /**
   * Get current provider key
   */
  getCurrentProviderKey: () => ProviderKey | undefined;

  /**
   * Switch to a different provider by Id
   */
  selectProviderById: (providerId: string) => void;

  /**
   * Switch to a different provider by key
   */
  selectProviderByKey: (providerKey: ProviderKey) => void;

  /** Edits the current provider's draft; the applied settings wait for Apply. */
  updateCurrentSettings: (updates: Partial<ProviderSettings>) => void;

  /** Drops the unapplied draft; a no-op while an apply runs, which saves it. */
  discardDraft: () => void;

  /** Promotes the draft to the applied settings, requests a refetch, returns them. */
  saveSettings: () => Promise<ProviderSettings>;

  /**
   * Reset current provider to defaults
   */
  resetCurrentSettings: () => void;

  /** Drops the draft once `saved` has reached the times; a newer draft stays. */
  markSettingsApplied: (saved: ProviderSettings) => void;

  /**
   * Runs `run` as the one apply in flight, tracking its step. Resolves false
   * without running while another apply is in flight.
   */
  runApply: (run: (onStep: (step: ApplyStep) => void) => Promise<void>) => Promise<boolean>;

  /**
   * Clear the reapply flag once the forced refetch has succeeded.
   */
  clearPendingReapply: () => void;

  /** Records what the provider used for the stored times; null if unreported. */
  setInEffect: (settings: ProviderSettings | null) => void;
}

type ProviderSettingsStore = ProviderSettingsState & ProviderSettingsActions;

// Helper to get provider key by Id
const getProviderKeyById = (id: string): ProviderKey | undefined => {
  const entry = Object.entries(PRAYER_TIME_PROVIDERS).find(([_, provider]) => provider.id === id);
  return entry ? (entry[0] as ProviderKey) : undefined;
};

const getProviderDefaultsById = (providerId: string): ProviderSettings => {
  const providerKey = getProviderKeyById(providerId);
  if (!providerKey) return {} as ProviderSettings;

  const config = PRAYER_TIME_PROVIDERS[providerKey];

  switch (providerId) {
    case PRAYER_TIME_PROVIDERS.ALADHAN.id: // ALADHAN
      return {
        method: config.defaults.method,
        madhab: config.defaults.school,
        midnightMode: config.defaults.midnightMode,
        latitudeAdjustment: config.defaults.latitudeAdjustment,
      } as AladhanSettings;
    default:
      return {} as ProviderSettings;
  }
};

// Unset and null both leave the choice to the provider.
const unset = (value: unknown) => value ?? undefined;

const sameValues = (a: unknown, b: unknown): boolean => {
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) {
    return unset(a) === unset(b);
  }
  const left = a as Record<string, unknown>;
  const right = b as Record<string, unknown>;
  return [...new Set([...Object.keys(left), ...Object.keys(right)])].every((key) =>
    sameValues(left[key], right[key])
  );
};

// A timing at zero moves nothing, the same as a timing left out.
const movedTimings = (tune: ProviderSettings["tune"]) =>
  Object.fromEntries(Object.entries(tune ?? {}).filter(([, minutes]) => minutes !== 0));

/** Whether two settings ask the provider for the same times. */
const sameSettings = (a: ProviderSettings | undefined, b: ProviderSettings | undefined) => {
  const { tune: leftTune, ...left } = a ?? {};
  const { tune: rightTune, ...right } = b ?? {};
  return sameValues(movedTimings(leftTune), movedTimings(rightTune)) && sameValues(left, right);
};

const initialState: ProviderSettingsState = {
  currentProviderId: PRAYER_TIME_PROVIDERS.ALADHAN.id,
  allSettings: {
    [PRAYER_TIME_PROVIDERS.ALADHAN.id]: getProviderDefaultsById(PRAYER_TIME_PROVIDERS.ALADHAN.id),
  },
  draft: null,
  isModified: false,
  isLoading: false,
  error: null,
  pendingReapply: false,
  inEffect: null,
  applying: false,
  applyStep: null,
};

type PersistedProviderSettings = {
  currentProviderId: number | string;
  allSettings: Record<string, any>;
  pendingReapply?: boolean;
};

const V0_PROVIDER_ID_MAP: Record<string, string> = { "1": "aladhan" };

/**
 * Only runs for a persisted version behind the current one, so every path requests a
 * reapply: such an install's times are not guaranteed to reflect its stored settings.
 */
export const migrateProviderSettings = (persisted: any, version: number) => {
  const old = persisted as PersistedProviderSettings;

  if (version === 0) {
    const newId =
      typeof old.currentProviderId === "number"
        ? V0_PROVIDER_ID_MAP[String(old.currentProviderId)] || "aladhan"
        : old.currentProviderId;
    const newSettings: Record<string, any> = {};
    for (const [key, value] of Object.entries(old.allSettings)) {
      newSettings[V0_PROVIDER_ID_MAP[key] || key] = value;
    }
    return { ...old, currentProviderId: newId, allSettings: newSettings, pendingReapply: true };
  }

  return { ...old, pendingReapply: true };
};

export const useProviderSettingsStore = create<ProviderSettingsStore>()(
  devtools(
    persist(
      (set, get) => ({
        ...initialState,

        getCurrentSettings: <T = ProviderSettings>() => {
          const state = get();
          return state.allSettings[state.currentProviderId] as T | undefined;
        },

        getDraftSettings: () => {
          const state = get();
          return state.draft ?? state.allSettings[state.currentProviderId];
        },

        getCurrentProviderKey: () => {
          const state = get();
          return getProviderKeyById(state.currentProviderId);
        },

        selectProviderById: (providerId) => {
          set((state) => {
            // Initialize provider settings if not exists
            const newSettings =
              state.allSettings[providerId] || getProviderDefaultsById(providerId);

            return {
              currentProviderId: providerId,
              allSettings: {
                ...state.allSettings,
                [providerId]: newSettings,
              },
              draft: null,
              isModified: false,
              error: null,
            };
          });
        },

        selectProviderByKey: (providerKey) => {
          const providerId = PRAYER_TIME_PROVIDERS[providerKey]?.id;
          if (providerId) {
            get().selectProviderById(providerId);
          }
        },

        updateCurrentSettings: (updates: Partial<ProviderSettings>) => {
          set((state) => {
            const applied = state.allSettings[state.currentProviderId];
            const draft = {
              ...(state.draft ?? applied ?? getProviderDefaultsById(state.currentProviderId)),
              ...updates,
            };
            // An edit back to the applied settings leaves nothing to apply, unless
            // those have not reached the times yet.
            return sameSettings(draft, applied) && !state.pendingReapply
              ? { draft: null, isModified: false, error: null }
              : { draft, isModified: true, error: null };
          });
        },

        discardDraft: () => {
          if (get().applying) return;
          set({ draft: null, isModified: false, error: null });
        },

        saveSettings: async () => {
          set({ isLoading: true, error: null });

          try {
            const state = get();
            const edited = state.draft ?? state.allSettings[state.currentProviderId];

            if (!edited) {
              throw new Error("No settings found for current provider");
            }

            // The draft stays until the times land, so a failed fetch leaves it to retry;
            // the reapply request carries the change across a kill mid-apply.
            set({
              allSettings: {
                ...state.allSettings,
                [state.currentProviderId]: edited,
              },
              pendingReapply: true,
              isLoading: false,
            });
            return edited;
          } catch (error) {
            set({
              error: (error as Error).message || "Failed to save settings",
              isLoading: false,
            });
            throw error;
          }
        },

        resetCurrentSettings: () => {
          set((state) => ({
            allSettings: {
              ...state.allSettings,
              [state.currentProviderId]: getProviderDefaultsById(state.currentProviderId),
            },
            isModified: false,
            error: null,
          }));
        },

        markSettingsApplied: (saved) =>
          set((state) =>
            // The draft is the saved object until an edit replaces it.
            state.draft === null || state.draft === saved
              ? { draft: null, isModified: false, pendingReapply: false }
              : { pendingReapply: false }
          ),

        runApply: async (run) => {
          if (get().applying) return false;
          set({ applying: true });
          try {
            await run((step) => set({ applyStep: step }));
            return true;
          } finally {
            set({ applying: false, applyStep: null });
          }
        },

        clearPendingReapply: () => set({ pendingReapply: false }),

        setInEffect: (settings) => set({ inEffect: settings }),
      }),
      withPersistReadLog({
        name: PERSIST_STORE.PROVIDER_SETTINGS,
        // 3: `inEffect`, which the migration's refetch fills.
        version: 3,
        storage: createJSONStorage(() => Storage),
        partialize: (state) => ({
          currentProviderId: state.currentProviderId,
          allSettings: state.allSettings,
          pendingReapply: state.pendingReapply,
          inEffect: state.inEffect,
        }),
        migrate: migrateProviderSettings,
      })
    ),
    { name: "ProviderSettings" }
  )
);

const HYDRATION_TIMEOUT_MS = 5000;

/**
 * Reads the reapply flag once the store has rehydrated. Read synchronously at startup
 * the store still holds its defaults, which reports no reapply is due. The flag stays
 * persisted on timeout, so the next launch tries again.
 */
export const awaitPendingReapply = async (): Promise<boolean> => {
  await waitForHydration(useProviderSettingsStore.persist, {
    timeoutMs: HYDRATION_TIMEOUT_MS,
    onTimeout: () =>
      AppLogger.create("prayertimes").w(
        "Settings",
        "provider settings hydration timed out — deferring the reapply to the next launch"
      ),
  });

  return useProviderSettingsStore.getState().pendingReapply;
};

export default useProviderSettingsStore;
