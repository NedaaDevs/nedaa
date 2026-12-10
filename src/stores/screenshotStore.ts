import { create } from "zustand";

import type { ScreenshotLocale, ScreenshotScreenKey } from "@/constants/Screenshot";
import { AppLocale } from "@/enums/app";
import type { ShotStep } from "@/screenshot-mode/shotSteps";

export type ScreenshotState = {
  screen: ScreenshotScreenKey | null;
  locale: ScreenshotLocale;
  seed: string | null;
  payload: Record<string, unknown> | null;
  // The capture tool's id for this shot, when a tool asked for it.
  token: string | null;
  // A film's name and what the app does once its screen is ready.
  shotId: string | null;
  steps: readonly ShotStep[];
  // The scenario's wall clock, as HH:mm in its city, for the status bar.
  clock: string | null;
  setShot: (input: {
    screen: ScreenshotScreenKey;
    locale: ScreenshotLocale;
    seed: string;
    payload: Record<string, unknown>;
    token?: string;
    id?: string;
    steps?: readonly ShotStep[];
    clock?: string;
  }) => void;
  reset: () => void;
};

export const useScreenshotStore = create<ScreenshotState>((set) => ({
  screen: null,
  locale: AppLocale.EN,
  seed: null,
  payload: null,
  token: null,
  shotId: null,
  steps: [],
  clock: null,
  setShot: ({ screen, locale, seed, payload, token, id, steps, clock }) =>
    set({
      screen,
      locale,
      seed,
      payload,
      token: token ?? null,
      shotId: id ?? null,
      steps: steps ?? [],
      clock: clock ?? null,
    }),
  reset: () =>
    set({
      screen: null,
      locale: AppLocale.EN,
      seed: null,
      payload: null,
      token: null,
      shotId: null,
      steps: [],
      clock: null,
    }),
}));
