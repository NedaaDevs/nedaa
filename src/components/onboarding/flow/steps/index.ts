import type { ComponentType } from "react";

import { AlarmsStep } from "@/components/onboarding/flow/steps/AlarmsStep";
import { AlertsStep } from "@/components/onboarding/flow/steps/AlertsStep";
import { CityStep } from "@/components/onboarding/flow/steps/CityStep";
import { LanguageStep } from "@/components/onboarding/flow/steps/LanguageStep";
import { ReaderChoiceStep } from "@/components/onboarding/flow/steps/ReaderChoiceStep";
import { TimesStep } from "@/components/onboarding/flow/steps/TimesStep";
import { WelcomeStep } from "@/components/onboarding/flow/steps/WelcomeStep";
import { WhatsNewStep } from "@/components/onboarding/flow/steps/WhatsNewStep";
import type { StepProps } from "@/components/onboarding/flow/types";
import { ONBOARDING_STEP as S, type OnboardingStepId } from "@/constants/Onboarding";

/** One component per step id; a Record keeps a missing step a build error. */
export const STEP_COMPONENT: Record<OnboardingStepId, ComponentType<StepProps>> = {
  [S.WELCOME]: WelcomeStep,
  [S.LANGUAGE]: LanguageStep,
  [S.CITY]: CityStep,
  [S.TIMES]: TimesStep,
  [S.ALERTS]: AlertsStep,
  [S.ALARMS]: AlarmsStep,
  [S.WHATS_NEW]: WhatsNewStep,
  [S.READER]: ReaderChoiceStep,
};
