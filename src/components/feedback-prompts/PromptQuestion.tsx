import { useTranslation } from "react-i18next";

import { StepBody } from "@/components/onboarding/flow/StepBody";
import { StepHeading } from "@/components/onboarding/flow/StepHeading";
import type { StepProps } from "@/components/onboarding/flow/types";
import { Button } from "@/components/ui/button";
import { centredAt, EXPANDED_WIDTH } from "@/components/ui/expanded";
import { ChoiceGroup, ChoiceRow } from "@/components/ui/choice-row";
import { Input } from "@/components/ui/input";
import { LIST_ROW_VARIANT } from "@/components/ui/list-row";
import { BelowFixedBar } from "@/contexts/UnderStatusBarContext";
import { SkyOccluder } from "@/components/ui/sky-background";
import { VStack } from "@/components/ui/vstack";
import {
  HEARD_FROM_LABEL,
  OPINION_LABEL,
  REASON_LABEL,
  REASON_TITLE,
  WISH_LABEL,
} from "@/constants/feedbackPromptCopy";
import {
  ANSWER_TEXT_LIMIT,
  HEARD_FROM,
  OPINION,
  PROMPT_STEP,
  type QuestionStep,
  type Wish,
} from "@/constants/FeedbackPrompts";
import {
  chooseOpinion,
  questionPlace,
  reasonsFor,
  toggleReason,
  toggleWish,
  wishesInOrder,
  type PromptAnswers,
} from "@/utils/feedbackQuestions";

const TEXT_MIN_HEIGHT = 88;
const COLUMN = centredAt(EXPANDED_WIDTH.COLUMN);
/** Not knowing is offered apart from the places someone can name. */
const LISTED_SOURCES = Object.values(HEARD_FROM).filter((key) => key !== HEARD_FROM.FORGOT);

type Option = { key: string; label: string; selected: boolean; choose: () => PromptAnswers };

type Written = { value: string; edit: (text: string) => PromptAnswers };

type Question = {
  title: string;
  multiple: boolean;
  options: readonly Option[];
  /** The field under the answers, while the answer that needs one is chosen. */
  written: Written | null;
  /** An answer kept off the list, as a quiet button above the bottom bar. */
  aside?: { label: string; choose: () => PromptAnswers };
};

type Props = Pick<StepProps, "headingRef" | "onHeadingLayout"> & {
  step: QuestionStep;
  answers: PromptAnswers;
  wishOrder: readonly Wish[];
  onAnswer: (answers: PromptAnswers) => void;
  /** The answer from the button, which shows no chosen state. */
  onAside: (answers: PromptAnswers) => void;
};

const useQuestion = ({
  step,
  answers,
  wishOrder,
}: Pick<Props, "step" | "answers" | "wishOrder">): Question => {
  const { t } = useTranslation();
  switch (step) {
    case PROMPT_STEP.OPINION:
      return {
        title: t("feedbackPrompts.opinion.title"),
        multiple: false,
        options: Object.values(OPINION).map((key) => ({
          key,
          label: t(OPINION_LABEL[key]),
          selected: answers.opinion === key,
          choose: () => chooseOpinion(answers, key),
        })),
        written: null,
      };
    case PROMPT_STEP.REASON:
      return {
        title: t(REASON_TITLE[answers.opinion ?? OPINION.OK]),
        multiple: true,
        options: reasonsFor(answers).map((key) => ({
          key,
          label: t(REASON_LABEL[key]),
          selected: answers.reasons.includes(key),
          choose: () => toggleReason(answers, key),
        })),
        written: {
          value: answers.reasonText,
          edit: (reasonText) => ({ ...answers, reasonText }),
        },
      };
    case PROMPT_STEP.WISHES:
      return {
        title: t("feedbackPrompts.wish.title"),
        multiple: true,
        options: wishesInOrder(wishOrder).map((key) => ({
          key,
          label: t(WISH_LABEL[key]),
          selected: answers.wishes.includes(key),
          choose: () => toggleWish(answers, key),
        })),
        written: { value: answers.wishText, edit: (wishText) => ({ ...answers, wishText }) },
      };
    case PROMPT_STEP.SOURCE:
      return {
        title: t("feedbackPrompts.source.title"),
        multiple: false,
        options: LISTED_SOURCES.map((key) => ({
          key,
          label: t(HEARD_FROM_LABEL[key]),
          selected: answers.source === key,
          choose: () => ({ ...answers, source: key }),
        })),
        aside: {
          label: t(HEARD_FROM_LABEL[HEARD_FROM.FORGOT]),
          choose: () => ({ ...answers, source: HEARD_FROM.FORGOT }),
        },
        written:
          answers.source === HEARD_FROM.OTHER
            ? { value: answers.sourceText, edit: (sourceText) => ({ ...answers, sourceText }) }
            : null,
      };
  }
};

/** One question: its title, its answers, and a field for the open one. */
export const PromptQuestion = ({
  step,
  answers,
  wishOrder,
  onAnswer,
  onAside,
  headingRef,
  onHeadingLayout,
}: Props) => {
  const { t } = useTranslation();
  const { title, multiple, options, written, aside } = useQuestion({ step, answers, wishOrder });
  const textLabel = t("feedbackPrompts.textLabel");

  return (
    <BelowFixedBar>
      <VStack flex={1}>
        <StepBody keyboardShouldPersistTaps="handled">
          <StepHeading
            headingRef={headingRef}
            onHeadingLayout={onHeadingLayout}
            progress={t("onboarding.progress", questionPlace(step))}
            title={title}
            body={multiple ? t("feedbackPrompts.chooseAny") : undefined}
          />
          <SkyOccluder>
            <ChoiceGroup label={title} variant={LIST_ROW_VARIANT.GROUPED} multiple={multiple}>
              {options.map(({ key, label, selected, choose }) => (
                <ChoiceRow
                  key={key}
                  title={label}
                  selected={selected}
                  onPress={() => onAnswer(choose())}
                />
              ))}
            </ChoiceGroup>
          </SkyOccluder>
          {written ? (
            <SkyOccluder>
              <Input
                multiline
                minHeight={TEXT_MIN_HEIGHT}
                maxLength={ANSWER_TEXT_LIMIT}
                value={written.value}
                onChangeText={(text) => onAnswer(written.edit(text))}
                placeholder={textLabel}
                accessibilityLabel={textLabel}
              />
            </SkyOccluder>
          ) : null}
        </StepBody>
        {aside ? (
          <SkyOccluder style={COLUMN}>
            <Button
              intent="link"
              accessibilityRole="button"
              accessibilityLabel={aside.label}
              onPress={() => onAside(aside.choose())}>
              <Button.Text>{aside.label}</Button.Text>
            </Button>
          </SkyOccluder>
        ) : null}
      </VStack>
    </BelowFixedBar>
  );
};
