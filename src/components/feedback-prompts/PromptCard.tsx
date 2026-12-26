import { useEffect } from "react";
import { router } from "expo-router";
import { X } from "lucide-react-native";
import { useTranslation } from "react-i18next";

import { OccasionRowFrame } from "@/components/hijri/OccasionRow";
import { Box } from "@/components/ui/box";
import { HStack } from "@/components/ui/hstack";
import { Icon } from "@/components/ui/icon";
import { ListGroup } from "@/components/ui/list-group";
import { Pressable } from "@/components/ui/pressable";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import {
  PROMPT_AUDIENCE,
  PROMPT_ENTRY,
  PROMPT_STATE,
  PROMPT_TAP,
  type PromptAudience,
} from "@/constants/FeedbackPrompts";
import { useScreenLive } from "@/hooks/useScreenLive";
import { trackDecline } from "@/services/feedbackPromptStats";
import { useDebugModeStore } from "@/stores/debugMode";
import { isMoreCardOut, useFeedbackPromptsStore } from "@/stores/feedbackPrompts";
import { useQuranAudioStore } from "@/stores/quranAudio";
import { QURAN_PLAYER_STATE } from "@/types/quran-audio";
import { localDay, mayShowMoreCard } from "@/utils/feedbackPromptRules";
import { getLastRatingAskedAt } from "@/utils/reviewPrompt";

const CARD = {
  [PROMPT_AUDIENCE.UPGRADER]: {
    title: "feedbackPrompts.invite.title",
    line: "feedbackPrompts.card.few",
    entry: PROMPT_ENTRY.QUESTIONS,
  },
  [PROMPT_AUDIENCE.NEW_USER]: {
    title: "feedbackPrompts.wish.title",
    line: "feedbackPrompts.card.two",
    entry: PROMPT_ENTRY.MORE,
  },
} as const satisfies Record<PromptAudience, object>;

/** Whose card rests on Today now; the new-user one shows on its own days. */
const useCardAudience = (): PromptAudience | null =>
  useFeedbackPromptsStore((state) => {
    if (state.invite === PROMPT_STATE.CARD) return PROMPT_AUDIENCE.UPGRADER;
    return isMoreCardOut(state) ? PROMPT_AUDIENCE.NEW_USER : null;
  });

/** Uses up one of the new-user card's days, only while Today can draw it. */
const useMoreCardDay = (drawable: boolean) => {
  const due = useFeedbackPromptsStore(
    ({ invite, more }) => invite !== PROMPT_STATE.CARD && more === PROMPT_STATE.CARD
  );
  const openedDay = useFeedbackPromptsStore((state) => state.lastOpenedDay);

  useEffect(() => {
    const today = localDay(new Date());
    // The card shows on the day counted last, so an uncounted one waits.
    if (!drawable || !due || openedDay !== today) return;
    const { moreShownDays: shownDays, noteMoreShown } = useFeedbackPromptsStore.getState();
    const askedAt = getLastRatingAskedAt();
    const ratingDay = askedAt === null ? null : localDay(new Date(askedAt));
    if (mayShowMoreCard({ today, shownDays, ratingDay })) noteMoreShown(today);
  }, [drawable, due, openedDay]);
};

const RestingCard = () => {
  const { t } = useTranslation();
  const audience = useCardAudience();
  const reciting = useQuranAudioStore((s) => s.playerState === QURAN_PLAYER_STATE.PLAYING);
  const live = useScreenLive();
  useMoreCardDay(live && !reciting);
  if (audience === null || reciting) return null;
  const { title, line, entry } = CARD[audience];

  const open = () => {
    useFeedbackPromptsStore.getState().begin(audience);
    router.push({ pathname: BACK_DESTINATION.FEEDBACK_QUESTIONS.href, params: { start: entry } });
  };
  const close = () => {
    useFeedbackPromptsStore.getState().close(audience);
    // Only the upgrade page says that declining is counted.
    if (audience === PROMPT_AUDIENCE.UPGRADER) trackDecline(PROMPT_TAP.CARD_CLOSED, audience);
  };

  return (
    <ListGroup>
      <HStack alignItems="center">
        <Box flex={1}>
          <OccasionRowFrame
            title={t(title)}
            line={t(line)}
            accessibilityLabel={t("a11y.join", { first: t(title), second: t(line) })}
            onPress={open}
          />
        </Box>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("feedbackPrompts.card.close")}
          onPress={close}
          minWidth="$target"
          minHeight="$target"
          alignItems="center"
          justifyContent="center"
          marginEnd="$1">
          <Icon as={X} size="sm" color="$muted" />
        </Pressable>
      </HStack>
    </ListGroup>
  );
};

/** The questions waiting on Today, until they are answered or closed. */
export const PromptCard = () => {
  const enabled = useDebugModeStore((state) => state.isEnabled);
  return enabled ? <RestingCard /> : null;
};
