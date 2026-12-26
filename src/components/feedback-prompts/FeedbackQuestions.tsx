import { useEffect, useEffectEvent, useRef, useState } from "react";
import { BackHandler, KeyboardAvoidingView, Platform, StyleSheet } from "react-native";
import { router } from "expo-router";
import { useTranslation } from "react-i18next";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from "react-native-reanimated";

import { DrawnHeart } from "@/components/feedback-prompts/DrawnHeart";
import { PromptQuestion } from "@/components/feedback-prompts/PromptQuestion";
import { OnboardingFrame } from "@/components/onboarding/flow/OnboardingFrame";
import { StepTransition } from "@/components/onboarding/flow/StepTransition";
import { WelcomeLayout } from "@/components/onboarding/flow/WelcomeLayout";
import { Button } from "@/components/ui/button";
import { centredAt, EXPANDED_WIDTH } from "@/components/ui/expanded";
import { SkyOccluder } from "@/components/ui/sky-background";
import { Text } from "@/components/ui/text";
import { useBrightness } from "@/components/ui/theme-color";
import { VStack } from "@/components/ui/vstack";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import {
  CHOICE_FADE_MS,
  CHOICE_SHOWN_MS,
  ENTRY_AUDIENCE,
  PROMPT_ENTRY,
  PROMPT_STEP,
  PROMPT_TAP,
  REASON,
  type PromptEntry,
  type PromptStep,
} from "@/constants/FeedbackPrompts";
import {
  FRAME_MODE,
  STEP_DIRECTION,
  STEP_LOCK_MS,
  type StepDirection,
} from "@/constants/Onboarding";
import { SPLASH_MARK } from "@/constants/Splash";
import { PlatformType } from "@/enums/app";
import { useLayoutFocus } from "@/hooks/useLayoutFocus";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { useScreenReader } from "@/hooks/useScreenReader";
import { sendQueuedPrompts } from "@/services/feedbackPrompts";
import { trackDecline } from "@/services/feedbackPromptStats";
import { useFeedbackPromptsStore } from "@/stores/feedbackPrompts";
import { Report } from "@/types/feedback";
import {
  clearAnswer,
  hasAnswers,
  isAnswered,
  isQuestion,
  needsContinue,
  nextStep,
  NO_ANSWERS,
  answersAtTap,
  previousStep,
  questionPlace,
  type PromptAnswers,
} from "@/utils/feedbackQuestions";
import { mayCountUsage } from "@/utils/usageCounting";

const FIRST_STEP: Readonly<Record<PromptEntry, PromptStep>> = {
  [PROMPT_ENTRY.INVITE]: PROMPT_STEP.INVITE,
  [PROMPT_ENTRY.QUESTIONS]: PROMPT_STEP.OPINION,
  [PROMPT_ENTRY.MORE]: PROMPT_STEP.WISHES,
};

/** Keeps the buttons from stretching edge to edge on a foldable. */
const ACTIONS = centredAt(EXPANDED_WIDTH.DIALOG);

const leave = () => {
  if (router.canGoBack()) router.back();
  else router.replace(BACK_DESTINATION.HOME.href);
};

type Props = { entry: PromptEntry };

/** The invitation, the questions one at a time, and the thank-you. */
export const FeedbackQuestions = ({ entry }: Props) => {
  const { t } = useTranslation();
  const audience = ENTRY_AUDIENCE[entry];
  const [step, setStep] = useState<PromptStep>(FIRST_STEP[entry]);
  const [direction, setDirection] = useState<StepDirection>(STEP_DIRECTION.FORWARD);
  const [moved, setMoved] = useState(false);
  // Drawn from here and saved at each change: the saved copy goes at the end.
  const [answers, setAnswers] = useState<PromptAnswers>(
    () => useFeedbackPromptsStore.getState().draft?.answers ?? NO_ANSWERS
  );
  // Names the count only for someone whose Not now is counted.
  const [declineCounts] = useState(mayCountUsage);
  const wishOrder = useFeedbackPromptsStore((state) => state.wishOrder) ?? [];
  const { ref: headingRef, onLayout: onHeadingLayout, focus: focusHeading } = useLayoutFocus();
  const lockUntil = useRef(0);
  const ended = useRef(false);
  const tapAdvance = useRef<ReturnType<typeof setTimeout>>(undefined);
  const screenReader = useScreenReader();
  // The heart takes the mark's colour, so the two match on any ground.
  const markColor = SPLASH_MARK[useBrightness()];
  const reducedMotion = useReducedMotion();
  // The answered question fades before the next one moves in.
  const shown = useSharedValue(1);
  const fading = useAnimatedStyle(() => ({ opacity: shown.get() }));

  const arrive = useEffectEvent(() => {
    // Only once the next step is mounted, or the faded one shows again.
    shown.set(1);
    focusHeading();
    if (moved) lockUntil.current = Date.now() + STEP_LOCK_MS;
    if (step === PROMPT_STEP.THANKS || step === PROMPT_STEP.END) ended.current = true;
  });
  useEffect(() => {
    arrive();
  }, [step]);

  // Every way out ends here, so answers given halfway still count.
  useEffect(
    () => () => {
      clearTimeout(tapAdvance.current);
      useFeedbackPromptsStore.getState().finish(ended.current);
      void sendQueuedPrompts();
    },
    []
  );

  const declined = useRef(false);
  const locked = () => Date.now() < lockUntil.current;
  const save = (next: PromptAnswers) => {
    setAnswers(next);
    useFeedbackPromptsStore.getState().answer(next);
  };
  const go = (next: PromptStep, towards: StepDirection) => {
    clearTimeout(tapAdvance.current);
    setDirection(towards);
    setMoved(true);
    setStep(next);
    // Each screen left sends what stands, so a closed app loses nothing.
    useFeedbackPromptsStore.getState().stage();
    void sendQueuedPrompts();
  };
  const advance = () => {
    if (!locked()) go(nextStep(step, answers), STEP_DIRECTION.FORWARD);
  };
  const answer = (next: PromptAnswers) => {
    save(next);
    clearTimeout(tapAdvance.current);
    shown.set(1);
    // A screen reader user moves on with Continue, after hearing the choice.
    if (screenReader || !isQuestion(step) || !answersAtTap(next, step)) return;
    if (!reducedMotion) {
      shown.set(
        withDelay(CHOICE_SHOWN_MS - CHOICE_FADE_MS, withTiming(0, { duration: CHOICE_FADE_MS }))
      );
    }
    tapAdvance.current = setTimeout(
      () => go(nextStep(step, next), STEP_DIRECTION.FORWARD),
      CHOICE_SHOWN_MS
    );
  };
  const answerAside = (next: PromptAnswers) => {
    answer(next);
    // Nothing marks it as chosen, so a screen reader moves on too.
    if (screenReader) go(nextStep(step, next), STEP_DIRECTION.FORWARD);
  };
  const start = () => {
    if (locked()) return;
    useFeedbackPromptsStore.getState().begin(audience);
    advance();
  };
  const skip = () => {
    if (locked() || !isQuestion(step)) return;
    const next = clearAnswer(answers, step);
    save(next);
    go(nextStep(step, next), STEP_DIRECTION.FORWARD);
  };
  const decline = () => {
    if (declined.current) return;
    declined.current = true;
    trackDecline(PROMPT_TAP.NOT_NOW, audience);
    leave();
  };
  const back = () => {
    if (locked()) return;
    if (step === PROMPT_STEP.INVITE) {
      decline();
      return;
    }
    const previous = previousStep(step, audience);
    if (previous === null) leave();
    else go(previous, STEP_DIRECTION.BACK);
  };
  const reportProblem = () =>
    router.replace({
      pathname: BACK_DESTINATION.SETTINGS_FEEDBACK.href,
      params: { type: Report.BUG },
    });

  const onHardwareBack = useEffectEvent(() => back());
  useEffect(() => {
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      onHardwareBack();
      return true;
    });
    return () => subscription.remove();
  }, []);

  const asking = isQuestion(step);
  const place = asking ? questionPlace(step) : null;
  const heading = { headingRef, onHeadingLayout };
  const moreOffered = step === PROMPT_STEP.THANKS;

  const page = () => {
    if (asking) {
      return (
        <PromptQuestion
          {...heading}
          step={step}
          answers={answers}
          wishOrder={wishOrder}
          onAnswer={answer}
          onAside={answerAside}
        />
      );
    }
    if (step === PROMPT_STEP.INVITE) {
      return (
        <WelcomeLayout
          {...heading}
          title={t("feedbackPrompts.invite.title")}
          body={t("feedbackPrompts.invite.body")}>
          <VStack gap="$2" {...ACTIONS}>
            <Button
              size="lg"
              onPress={start}
              accessibilityLabel={t("feedbackPrompts.invite.start")}>
              <Button.Text>{t("feedbackPrompts.invite.start")}</Button.Text>
            </Button>
            <Button
              size="lg"
              intent="link"
              onPress={decline}
              accessibilityLabel={t("common.notNow")}>
              <Button.Text>{t("common.notNow")}</Button.Text>
            </Button>
          </VStack>
          <SkyOccluder>
            <Text size="sm" typography="body" color="$mutedSky" textAlign="center">
              {t(
                declineCounts ? "feedbackPrompts.invite.note" : "feedbackPrompts.invite.noteAnswers"
              )}
            </Text>
          </SkyOccluder>
        </WelcomeLayout>
      );
    }
    return (
      <WelcomeLayout
        {...heading}
        title={t("feedback.success.title")}
        accent={<DrawnHeart color={markColor} />}
        body={hasAnswers(answers) ? t("feedbackPrompts.thanks.body") : undefined}>
        <VStack gap="$2" {...ACTIONS}>
          <Button size="lg" onPress={leave} accessibilityLabel={t("feedback.success.done")}>
            <Button.Text>{t("feedback.success.done")}</Button.Text>
          </Button>
          {answers.reasons.includes(REASON.BROKEN) ? (
            <Button
              size="lg"
              intent="outline"
              onPress={reportProblem}
              accessibilityLabel={t("feedbackPrompts.thanks.report")}>
              <Button.Text>{t("feedbackPrompts.thanks.report")}</Button.Text>
            </Button>
          ) : null}
          {moreOffered ? (
            <Button
              size="lg"
              intent="outline"
              onPress={advance}
              accessibilityLabel={t("feedbackPrompts.thanks.more")}>
              <Button.Text>{t("feedbackPrompts.thanks.more")}</Button.Text>
            </Button>
          ) : null}
        </VStack>
      </WelcomeLayout>
    );
  };

  return (
    <KeyboardAvoidingView
      style={styles.fill}
      behavior={Platform.OS === PlatformType.IOS ? "padding" : undefined}>
      <OnboardingFrame
        mode={asking ? FRAME_MODE.CHROME : FRAME_MODE.BARE}
        progress={place ? t("onboarding.progress", place) : ""}
        fraction={place ? place.current / place.total : 0}
        canGoBack={!asking || previousStep(step, audience) !== null}
        busy={false}
        showPrimary={!asking || screenReader || needsContinue(answers, step)}
        primaryDisabled={asking && !isAnswered(answers, step)}
        primaryLabel={t("onboarding.continue")}
        onPrimary={advance}
        onBack={back}
        onSkip={skip}>
        <Animated.View style={[styles.fill, fading]}>
          <StepTransition key={step} direction={direction} inPlace={!moved}>
            {page()}
          </StepTransition>
        </Animated.View>
      </OnboardingFrame>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({ fill: { flex: 1 } });
