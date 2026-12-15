import { useRef } from "react";
import type { ViewInstance } from "react-native";
import { useTranslation } from "react-i18next";
import { BellOff } from "lucide-react-native";

import { ClockFigure } from "@/components/today/ClockFigure";
import { PRAYER_ICONS } from "@/components/today/prayerIcons";
import { Box } from "@/components/ui/box";
import { Grid } from "@/components/ui/grid";
import { Icon } from "@/components/ui/icon";
import { HStack } from "@/components/ui/hstack";
import { HighlightEdge } from "@/components/ui/material/edge";
import { Pressable } from "@/components/ui/pressable";
import { usePressScale } from "@/components/ui/pressable/pressScale";
import { Text } from "@/components/ui/text";
import { useThemeColor } from "@/components/ui/theme-color";
import { VStack } from "@/components/ui/vstack";
import { CLOCK_FIGURE_SIZE } from "@/constants/ClockFigure";
import { accentGlowShadow } from "@/constants/Elevation";
import {
  PRAYER_BAR_HEIGHT,
  PRAYER_BAR_INSET,
  PRAYER_CARD_STATE,
  PRAYER_CELL_HEIGHT,
} from "@/constants/PrayerCard";
import { NOTIFICATION_TYPE } from "@/constants/Notification";
import type { PrayerId } from "@/constants/Prayer";
import { useDeviceClass } from "@/hooks/useDeviceClass";
import { usePrayerCardText } from "@/hooks/usePrayerCardText";
import { useCardDay } from "@/hooks/useCardDay";
import { useNotificationStore } from "@/stores/notification";
import { usePreferencesStore } from "@/stores/preferences";
import { getEffectiveConfig } from "@/types/notification";
import { isLitCard, prayerCards, type PrayerCard } from "@/utils/prayerCards";
import { prayerGridColumns, spansRow } from "@/utils/prayerGridLayout";

export const PRAYER_GRID_PART = {
  RING: "prayer-grid-ring",
  BAR: "prayer-grid-bar",
  BAR_FILL: "prayer-grid-bar-fill",
  ATHAN_OFF: "prayer-grid-athan-off",
} as const;

/** The test id of one prayer's card. */
export const prayerCardId = (id: PrayerId) => `prayer-grid-card-${id}`;

type CardProps = {
  card: PrayerCard;
  name: string;
  /** The time's digits, and its AM or PM drawn smaller beside them. */
  figure: string;
  period: string;
  spoken: string;
  selected: boolean;
  /** Icon, name and time in a column, for a narrow cell in one long row. */
  stacked: boolean;
  /** The share of the way to the next prayer, drawn as a bar when lit. */
  progress: number | null;
  onPress: (opener: ViewInstance | null) => void;
};

/** Whether this prayer's athan alert is on, as its sheet's Athan switch shows it. */
const useAthanOn = (id: PrayerId) =>
  useNotificationStore(
    (state) =>
      getEffectiveConfig(
        id,
        NOTIFICATION_TYPE.PRAYER,
        state.settings.defaults,
        state.settings.overrides
      ).enabled
  );

/** A thin bar along the card's lower edge, filling from the last prayer. */
const ProgressBar = ({ share, inset }: { share: number; inset: CardInset }) => (
  <Box
    testID={PRAYER_GRID_PART.BAR}
    accessibilityElementsHidden
    importantForAccessibility="no-hide-descendants"
    position="absolute"
    start={inset}
    end={inset}
    bottom={PRAYER_BAR_INSET}
    height={PRAYER_BAR_HEIGHT}
    borderRadius="$pill"
    overflow="hidden"
    backgroundColor="$track">
    <Box
      testID={PRAYER_GRID_PART.BAR_FILL}
      height="100%"
      width={`${share * 100}%`}
      borderRadius="$pill"
      backgroundColor="$accent"
    />
  </Box>
);

/** The frame every card shares: its room, surface edge and shape. */
const CARD_FRAME = {
  gap: "$2.5",
  minHeight: PRAYER_CELL_HEIGHT,
  paddingVertical: "$2",
  borderRadius: "$card",
} as const;

/** A card's side padding; a card in one long row keeps less, for its time's line. */
const CARD_INSET = { WIDE: "$3.5", STACKED: "$2.5" } as const;
type CardInset = (typeof CARD_INSET)[keyof typeof CARD_INSET];

type FaceProps = Pick<CardProps, "card" | "name" | "figure" | "period" | "stacked"> & {
  lit: boolean;
  past: boolean;
  athanOff: boolean;
};

/** A card's inside: the edge, its glyph, its name, and its time leading. */
const CardFace = ({ card, name, figure, period, stacked, lit, past, athanOff }: FaceProps) => {
  const ink = past ? "$mutedSky" : "$fg";
  return (
    <>
      <HighlightEdge radius={CARD_FRAME.borderRadius} />
      <Box opacity={past ? 0.6 : 1}>
        <Icon as={PRAYER_ICONS[card.id]} size="md" color={lit ? "$accent" : "$muted"} />
      </Box>
      {/* Title line boxes, so the name and the time fit the cell. */}
      <VStack flexShrink={1}>
        <HStack alignItems="center" gap="$1.5">
          <Text
            flexShrink={1}
            size="md"
            fontWeight={lit ? "600" : "500"}
            typography="title"
            color={lit ? "$accentText" : "$mutedSky"}>
            {name}
          </Text>
          {/* Spoken in the card's label, so hidden here. */}
          {athanOff ? (
            <Box
              testID={PRAYER_GRID_PART.ATHAN_OFF}
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants">
              <Icon as={BellOff} size="xs" color="$muted" />
            </Box>
          ) : null}
        </HStack>
        <ClockFigure
          figure={figure}
          period={period}
          size={stacked ? CLOCK_FIGURE_SIZE.ROW : CLOCK_FIGURE_SIZE.CARD}
          color={ink}
        />
      </VStack>
    </>
  );
};

/** One prayer, its time leading: quiet, or tinted, ringed and lit when next. */
const PrayerCardView = ({
  card,
  name,
  figure,
  period,
  spoken,
  selected,
  stacked,
  progress,
  onPress,
}: CardProps) => {
  const { t } = useTranslation();
  // Held from mount: a ref handed over later is never attached.
  const self = useRef<ViewInstance>(null);
  const press = usePressScale();
  const glow = accentGlowShadow(useThemeColor("$accentGlow"));
  const current = card.state === PRAYER_CARD_STATE.CURRENT;
  const next = isLitCard(card);
  const past = card.state === PRAYER_CARD_STATE.PAST;
  const athanOff = !useAthanOn(card.id);
  const inset = stacked ? CARD_INSET.STACKED : CARD_INSET.WIDE;
  const stateLabel = t(
    current
      ? "a11y.today.prayerCardCurrent"
      : next
        ? "a11y.today.prayerCardNext"
        : "a11y.today.prayerCard",
    { prayer: name, time: spoken }
  );

  return (
    <Pressable
      ref={self}
      testID={prayerCardId(card.id)}
      onPress={() => onPress(self.current)}
      // The state shows only as colour on screen, so the label carries it.
      accessibilityLabel={
        athanOff
          ? t("a11y.join", { first: stateLabel, second: t("a11y.today.athanOff") })
          : stateLabel
      }
      accessibilityHint={t("a11y.today.prayerCardHint")}
      accessibilityState={{ selected }}
      transition={press.transition}
      animateOnly={press.animateOnly}
      pressStyle={press.pressStyle}
      {...CARD_FRAME}
      paddingHorizontal={inset}
      flexDirection={stacked ? "column" : "row"}
      alignItems={stacked ? "flex-start" : "center"}
      backgroundColor={next ? "$accentSoft" : "$surfaceQuiet"}
      style={next ? { boxShadow: glow } : undefined}>
      <CardFace
        card={card}
        name={name}
        figure={figure}
        period={period}
        stacked={stacked}
        lit={next}
        past={past}
        athanOff={athanOff}
      />
      {/* Drawn over the card, so a ring moves nothing; the chosen ring wins. */}
      {selected || next ? (
        <Box
          testID={PRAYER_GRID_PART.RING}
          position="absolute"
          top={0}
          bottom={0}
          start={0}
          end={0}
          pointerEvents="none"
          borderRadius="$card"
          borderWidth={selected ? 2 : 1}
          borderColor={selected ? "$accent" : "$accentRing"}
        />
      ) : null}
      {next && progress !== null ? <ProgressBar share={progress} inset={inset} /> : null}
    </Pressable>
  );
};

type Props = {
  /** The prayer chosen on Today, ringed here and lit on the day's arc. */
  selected?: PrayerId;
  /** Gets the pressed card too, where reader focus returns after its sheet. */
  onSelect: (id: PrayerId, opener: ViewInstance | null) => void;
  /** Only the leading prayer's card, across the row, as a short preview. */
  nextOnly?: boolean;
  /** A bar in the lit card, filling from the last prayer to the next. */
  progress?: boolean;
};

/** The day's prayers: two columns, or one row when wide; a lone last card spans. */
export const PrayerGrid = ({ selected, onSelect, nextOnly = false, progress = false }: Props) => {
  const { now, day, following, previous } = useCardDay();
  const cardText = usePrayerCardText();
  const device = useDeviceClass();
  const textSize = usePreferencesStore((state) => state.textSize);

  if (!day) return null;

  const { lead, cards, progress: share } = prayerCards(day, now, following, previous);
  const shown = nextOnly ? [lead] : cards;
  const columns = nextOnly ? 1 : prayerGridColumns(device, textSize, shown.length);

  return (
    <Grid columns={columns} gap="$2.5">
      {shown.map((card, index) => {
        const { name, figure, period, spoken } = cardText(card, day);
        return (
          <Grid.Item key={card.id} wide={nextOnly || spansRow(index, shown.length, columns)}>
            <PrayerCardView
              card={card}
              name={name}
              figure={figure}
              period={period}
              spoken={spoken}
              selected={card.id === selected}
              stacked={columns > 2}
              progress={progress ? share : null}
              onPress={(opener) => onSelect(card.id, opener)}
            />
          </Grid.Item>
        );
      })}
    </Grid>
  );
};
