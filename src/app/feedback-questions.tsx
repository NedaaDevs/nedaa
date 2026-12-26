import { Redirect, useLocalSearchParams } from "expo-router";

import { FeedbackQuestions } from "@/components/feedback-prompts/FeedbackQuestions";
import { ScreenSky } from "@/components/ui/sky-background";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import { ENTRY_AUDIENCE, PROMPT_ENTRY, type PromptEntry } from "@/constants/FeedbackPrompts";
import { useDebugModeStore } from "@/stores/debugMode";
import { useFeedbackPromptsStore } from "@/stores/feedbackPrompts";

const ENTRIES: readonly PromptEntry[] = Object.values(PROMPT_ENTRY);

/** The questions, from the entry in the link; Today where none can be asked. */
const FeedbackQuestionsScreen = () => {
  const { start } = useLocalSearchParams<{ start?: string }>();
  const enabled = useDebugModeStore((state) => state.isEnabled);
  const entry = ENTRIES.find((value) => value === start);
  const begunFor = useFeedbackPromptsStore((state) => state.draft?.audience);
  // The invitation begins the answers itself; elsewhere they must be begun.
  const answerable =
    entry !== undefined && (entry === PROMPT_ENTRY.INVITE || begunFor === ENTRY_AUDIENCE[entry]);
  if (!enabled || !answerable) return <Redirect href={BACK_DESTINATION.HOME.href} />;
  return (
    <ScreenSky>
      <FeedbackQuestions entry={entry} />
    </ScreenSky>
  );
};

export default FeedbackQuestionsScreen;
