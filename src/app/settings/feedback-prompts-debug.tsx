import { useState } from "react";
import { ScrollView } from "react-native";
import { Redirect, router } from "expo-router";

import { CompletionSample } from "@/components/feedback-prompts/CompletionSample";
import { OpaqueBackground } from "@/components/ui/background";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { HStack } from "@/components/ui/hstack";
import { ScreenHeader } from "@/components/ui/screen-header";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import { DEBUG_SCREEN } from "@/constants/DebugScreens";
import {
  OPINION,
  PROMPT_AUDIENCE,
  PROMPT_ENTRY,
  type Opinion,
  type PromptEntry,
} from "@/constants/FeedbackPrompts";
import { RATING_RESULT, type RatingResult } from "@/constants/ReviewPrompt";
import { sendQueuedPromptsNow } from "@/services/feedbackPrompts";
import { surveyAnswers } from "@/utils/surveyPayload";
import { useDebugModeStore } from "@/stores/debugMode";
import { useFeedbackPromptsStore } from "@/stores/feedbackPrompts";
import { localDay } from "@/utils/feedbackPromptRules";
import { chooseOpinion, NO_ANSWERS } from "@/utils/feedbackQuestions";
import { askStoreForRating, forgetRatingAsks } from "@/utils/reviewPrompt";

const RATING_SAID: Readonly<Record<RatingResult, string>> = {
  [RATING_RESULT.ASKED]: "Store asked. It may still show nothing; it never says.",
  [RATING_RESULT.UNAVAILABLE]: "This store has no dialog, so nothing shows.",
  [RATING_RESULT.SKIPPED]: "Not asked.",
};

const OPINION_ROWS: readonly { opinion: Opinion; label: string }[] = [
  { opinion: OPINION.LIKE, label: "Run the questions: I like it" },
  { opinion: OPINION.OK, label: "Run the questions: It's OK" },
  { opinion: OPINION.DISLIKE, label: "Run the questions: I don't like it" },
  { opinion: OPINION.PREVIOUS, label: "Run the questions: previous was better" },
];

const prompts = () => useFeedbackPromptsStore.getState();

const openQuestions = (start: PromptEntry) =>
  router.push({ pathname: BACK_DESTINATION.FEEDBACK_QUESTIONS.href, params: { start } });

const showInvite = () => {
  prompts().rehearse();
  openQuestions(PROMPT_ENTRY.INVITE);
};

const showUpgradeCard = () => {
  prompts().rehearse();
  prompts().presentInvite();
  router.dismissTo(BACK_DESTINATION.HOME.href);
};

const showNewUserCard = () => {
  const today = localDay(new Date());
  prompts().rehearse();
  // Today draws one card, and the upgrade one comes first.
  prompts().close(PROMPT_AUDIENCE.UPGRADER);
  prompts().countDay(today);
  prompts().presentMore();
  prompts().noteMoreShown(today);
  router.dismissTo(BACK_DESTINATION.HOME.href);
};

const runAs = (opinion: Opinion) => {
  prompts().rehearse();
  prompts().begin(PROMPT_AUDIENCE.UPGRADER);
  prompts().answer(chooseOpinion(NO_ANSWERS, opinion));
  openQuestions(PROMPT_ENTRY.QUESTIONS);
};

const Fact = ({ name, value }: { name: string; value: string }) => (
  <HStack justifyContent="space-between" gap="$3">
    <Text size="sm">{name}</Text>
    <Text size="sm" fontWeight="600" flexShrink={1}>
      {value}
    </Text>
  </HStack>
);

const Action = ({ label, onPress }: { label: string; onPress: () => void }) => (
  <Button intent="outline" onPress={onPress} accessibilityLabel={label}>
    <Button.Text>{label}</Button.Text>
  </Button>
);

const FeedbackPromptsDebugScreen = () => {
  const saved = useFeedbackPromptsStore();
  const enabled = useDebugModeStore((state) => state.isEnabled);
  const [said, setSaid] = useState<string | null>(null);
  const [sample, setSample] = useState<{ daily: boolean } | null>(null);

  if (!enabled) return <Redirect href={BACK_DESTINATION.HOME.href} />;
  if (sample) return <CompletionSample daily={sample.daily} onClose={() => setSample(null)} />;

  const tryRating = async () => {
    try {
      setSaid(RATING_SAID[await askStoreForRating()]);
    } catch (error) {
      setSaid(String(error));
    }
  };
  const send = async () => {
    await sendQueuedPromptsNow();
    setSaid(`${prompts().queue.length} left in the queue`);
  };
  const reset = () => {
    saved.reset();
    forgetRatingAsks();
    setSaid("Everything saved for the prompts is cleared");
  };

  return (
    <OpaqueBackground>
      <ScreenHeader
        title={DEBUG_SCREEN.FEEDBACK_PROMPTS.label}
        back={{ fallback: BACK_DESTINATION.SETTINGS_ABOUT }}
      />
      <ScrollView contentContainerStyle={{ paddingBottom: 40 }}>
        <VStack gap="$3" paddingHorizontal="$4" paddingTop="$6">
          <Card>
            <VStack gap="$2">
              <Fact name="Upgrade prompt" value={saved.invite} />
              <Fact name="New-user card" value={saved.more} />
              <Fact name="Days opened" value={String(saved.openedDates.length)} />
              <Fact name="Trying out" value={saved.rehearsing ? "yes, nothing is sent" : "no"} />
              {said ? (
                <Text size="sm" accessibilityLiveRegion="polite">
                  {said}
                </Text>
              ) : null}
            </VStack>
          </Card>

          <Action label="Show the upgrade page" onPress={showInvite} />
          <Action label="Show the upgrade card on Today" onPress={showUpgradeCard} />
          {OPINION_ROWS.map(({ opinion, label }) => (
            <Action key={opinion} label={label} onPress={() => runAs(opinion)} />
          ))}
          <Action label="Show the new-user card on Today" onPress={showNewUserCard} />
          <Action label="Ask the store for its rating dialog" onPress={() => void tryRating()} />
          <Action label="Athkar complete: morning" onPress={() => setSample({ daily: true })} />
          <Action label="Athkar complete: collection" onPress={() => setSample({ daily: false })} />

          <Card>
            <VStack gap="$2">
              <Fact name="Queue" value={String(saved.queue.length)} />
              {saved.queue.map(({ clientKey, revision, answers }) => (
                <Text key={clientKey} size="xs" color="$typographySecondary" selectable>
                  {`#${revision} ${JSON.stringify(surveyAnswers(answers))}`}
                </Text>
              ))}
            </VStack>
          </Card>
          <Action label="Send the queue now, for real" onPress={() => void send()} />
          <Action label="Reset all prompt state" onPress={reset} />
        </VStack>
      </ScrollView>
    </OpaqueBackground>
  );
};

export default FeedbackPromptsDebugScreen;
