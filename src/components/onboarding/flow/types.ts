import type { RefObject } from "react";
import type { ViewInstance } from "react-native";

import type { OnboardingPath } from "@/constants/Onboarding";

/** What the steps report during this session; the flow holds it. */
export type OnboardingSession = {
  languageRequested: boolean;
  /** A calculation was changed on the times step; its apply may still be owed. */
  calculationChanged: boolean;
};

export const NEW_SESSION: OnboardingSession = {
  languageRequested: false,
  calculationChanged: false,
};

/** A step's own primary action, drawn by the frame in place of Continue. */
export type StepPrimary = {
  label: string;
  onPress: () => void;
  /** Its work is running: the button waits, with a spinner unless motion is reduced; Back and Skip stay open. */
  busy?: boolean;
};

export type StepProps = {
  /** Moves on from this step, against the column of the next render. */
  onNext: () => void;
  /** The walk has ended and fades out: work still out must change nothing. */
  leaving?: boolean;
  /** True holds back and skip until the step's request settles. */
  setBusy: (busy: boolean) => void;
  session: OnboardingSession;
  setSession: (patch: Partial<OnboardingSession>) => void;
  /** Null keeps the frame's Continue. */
  setPrimary: (primary: StepPrimary | null) => void;
  /** True hides the frame's primary for this step; Back stays. */
  setPrimaryHidden: (hidden: boolean) => void;
  /** A handler takes every back for this step; null gives it to the flow. */
  setBack: (handler: (() => void) | null) => void;
  /** Clears a manual city picked in this run; one stored before it stays. */
  dropTriedCity: () => void;
  /** The step's heading view; it takes reader focus when the step arrives. */
  headingRef: RefObject<ViewInstance | null>;
  /** The heading view's layout: a focus on it waits for this. */
  onHeadingLayout: () => void;
  /** Moves reader focus to the heading, once the heading is laid out. */
  focusHeading: () => void;
  /** "N of M", read with the heading; empty on an uncounted page. */
  progress: string;
  /** The walk this step is part of. */
  path: OnboardingPath;
};
