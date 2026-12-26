import { Redirect, useLocalSearchParams } from "expo-router";

import { FeedbackQuestions } from "@/components/feedback-prompts/FeedbackQuestions";
import { ScreenSky } from "@/components/ui/sky-background";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import { PROMPT_ENTRY, type PromptEntry } from "@/constants/FeedbackPrompts";
import { useDebugModeStore } from "@/stores/debugMode";

const ENTRIES: readonly PromptEntry[] = Object.values(PROMPT_ENTRY);

/** The questions, from the entry named in the link; Today for any other. */
const FeedbackQuestionsScreen = () => {
  const { start } = useLocalSearchParams<{ start?: string }>();
  const enabled = useDebugModeStore((state) => state.isEnabled);
  const entry = ENTRIES.find((value) => value === start);
  if (!enabled || entry === undefined) return <Redirect href={BACK_DESTINATION.HOME.href} />;
  return (
    <ScreenSky>
      <FeedbackQuestions entry={entry} />
    </ScreenSky>
  );
};

export default FeedbackQuestionsScreen;
