import { use, useRef } from "react";
import type { ViewInstance } from "react-native";
import { parseISO } from "date-fns";
import { useTranslation } from "react-i18next";
import { BellOff } from "lucide-react-native";

import { ClockFigure } from "@/components/today/ClockFigure";
import { PRAYER_ICONS } from "@/components/today/prayerIcons";
import { Box } from "@/components/ui/box";
import { Grid } from "@/components/ui/grid";
import { Icon, ICON_SIZES, type IconProps, type IconSize } from "@/components/ui/icon";
import { HStack } from "@/components/ui/hstack";
import { HighlightEdge } from "@/components/ui/material/edge";
import { Pressable } from "@/components/ui/pressable";
import { usePressScale } from "@/components/ui/pressable/pressScale";
import { Text } from "@/components/ui/text";
import { useThemeColor } from "@/components/ui/theme-color";
import { VStack } from "@/components/ui/vstack";
import { HIDDEN_FROM_READER } from "@/constants/Accessibility";
import { CLOCK_FIGURE_SIZE } from "@/constants/ClockFigure";
import { accentGlowShadow } from "@/constants/Elevation";
import {
  PRAYER_BAR_HEIGHT,
  PRAYER_BAR_INSET,
  PRAYER_CARD_LAYOUT,
  PRAYER_CARD_STATE,
  PRAYER_CELL_HEIGHT,
  type PrayerCardLayout,
} from "@/constants/PrayerCard";
import { NOTIFICATION_TYPE } from "@/constants/Notification";
import type { PrayerId } from "@/constants/Prayer";
import { PanePairedContext } from "@/contexts/PaneWidthContext";
import { useShownPlace } from "@/contexts/ShownPlaceContext";
import type { ClockTime } from "@/hooks/useClockTime";
import { useDeviceClass } from "@/hooks/useDeviceClass";
import { usePrayerCardText } from "@/hooks/usePrayerCardText";
import { useCardDay } from "@/hooks/useCardDay";
import { useYourTime } from "@/hooks/useYourTime";
import { useNotificationStore } from "@/stores/notification";
import { usePreferencesStore } from "@/stores/preferences";
import { getEffectiveConfig } from "@/types/notification";
import type { BigSky } from "@/utils/bigSky";
import { isLitCard, prayerCards, type PrayerCard } from "@/utils/prayerCards";
import { prayerCardLayout, prayerGridColumns, spansRow } from "@/utils/prayerGridLayout";

export const PRAYER_GRID_PART = {
  RING: "prayer-grid-ring",
  BAR: "prayer-grid-bar",
  BAR_FILL: "prayer-grid-bar-fill",
  ATHAN_OFF: "prayer-grid-athan-off",
  MARK: "prayer-grid-mark",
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
  layout: PrayerCardLayout;
  /** In a pane beside another: less side padding, for the time's line. */
  snug: boolean;
  /** Set in a tall row: the card's least height, and whether its text is large. */
  tall?: BigSky["cards"];
  /** The time by the reader's own clock, when the place keeps another. */
  yours?: ClockTime;
  /** The share of the way to the next prayer, drawn as a bar when lit. */
  progress: number | null;
  /** A silent mark at the end of a card to read, such as a bell or a finger. */
  mark?: IconProps["as"];
  /** Unset draws a card to read, with nothing to open. */
  onPress?: (opener: ViewInstance | null) => void;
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

/** A card's side padding; a narrow card keeps less, for its time's line. */
const CARD_INSET = { WIDE: "$3.5", TIGHT: "$2.5" } as const;
type CardInset = (typeof CARD_INSET)[keyof typeof CARD_INSET];

/** The space between the grid's cards, and between a joined card's halves. */
const CARD_GRID_GAP = "$2.5";

const CARD_ICON_SIZE: IconSize = "md";
const CARD_ICON_LARGE: IconSize = "xl";

type FaceProps = Pick<
  CardProps,
  "card" | "name" | "figure" | "period" | "layout" | "snug" | "yours"
> & {
  lit: boolean;
  past: boolean;
  athanOff: boolean;
  large: boolean;
};

const CardIcon = ({
  card,
  lit,
  past,
  large,
}: Pick<FaceProps, "card" | "lit" | "past" | "large">) => (
  <Box opacity={past ? 0.6 : 1}>
    <Icon
      as={PRAYER_ICONS[card.id]}
      size={large ? CARD_ICON_LARGE : CARD_ICON_SIZE}
      color={lit ? "$accent" : "$muted"}
    />
  </Box>
);

/** The prayer's name, and a bell beside it when its athan is off. */
const CardName = ({
  name,
  lit,
  athanOff,
  large,
}: Pick<FaceProps, "name" | "lit" | "athanOff" | "large">) => (
  <HStack alignItems="center" gap="$1.5">
    <Text
      flexShrink={1}
      size={large ? "xl" : "md"}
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
);

const CardTime = ({
  figure,
  period,
  layout,
  past,
  lit,
  large,
  yours,
}: Pick<FaceProps, "figure" | "period" | "layout" | "past" | "lit" | "large" | "yours">) => (
  <>
    <ClockFigure
      figure={figure}
      period={period}
      size={
        large
          ? CLOCK_FIGURE_SIZE.ROW_LARGE
          : layout === PRAYER_CARD_LAYOUT.STACKED
            ? CLOCK_FIGURE_SIZE.ROW
            : CLOCK_FIGURE_SIZE.CARD
      }
      color={past ? "$mutedSky" : "$fg"}
    />
    {yours ? (
      <Text
        size="sm"
        typography="helper"
        fontWeight="500"
        color={lit ? "$accentText" : "$mutedSky"}>
        {yours.shown}
      </Text>
    ) : null}
  </>
);

/** A card's inside: its glyph, its name, and its time leading. */
const CardFace = (face: FaceProps) => (
  <>
    <CardIcon {...face} />
    {/* Title line boxes, so the name and the time fit the cell. */}
    <VStack flexShrink={1}>
      <CardName {...face} />
      <CardTime {...face} />
    </VStack>
  </>
);

/** A spanning card's inside, its halves as wide as the columns above: the name
 * in the first, and the time in the second where a column's card starts its own. */
const JoinedFace = (face: FaceProps) => (
  <HStack flex={1} alignItems="center" gap={CARD_GRID_GAP}>
    <HStack flex={1} alignItems="center" gap={CARD_FRAME.gap}>
      <CardIcon {...face} />
      <Box flexShrink={1}>
        <CardName {...face} />
      </Box>
    </HStack>
    {/* The inset sits inside the half: a flex child's own padding widens its share. */}
    <Box flex={1}>
      <HStack
        alignItems="center"
        gap={CARD_FRAME.gap}
        paddingStart={face.snug ? CARD_INSET.TIGHT : CARD_INSET.WIDE}>
        {/* The icon's room in a column's card. */}
        <Box width={ICON_SIZES[CARD_ICON_SIZE]} />
        <Box flexShrink={1}>
          <CardTime {...face} />
        </Box>
      </HStack>
    </Box>
  </HStack>
);

/** One prayer, its time leading: quiet, or tinted, ringed and lit when next. */
const PrayerCardView = ({
  card,
  name,
  figure,
  period,
  spoken,
  selected,
  layout,
  snug,
  tall,
  yours,
  progress,
  mark,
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
  const athanOn = useAthanOn(card.id);
  // Alerts belong to the user's own place, so another's cards carry no bell.
  const athanOff = !useShownPlace() && !athanOn;
  const stacked = layout === PRAYER_CARD_LAYOUT.STACKED;
  const Face = layout === PRAYER_CARD_LAYOUT.JOINED ? JoinedFace : CardFace;
  const large = tall?.large ?? false;
  const inset = (stacked && !large) || snug ? CARD_INSET.TIGHT : CARD_INSET.WIDE;
  const stateLabel = t(
    current
      ? "a11y.today.prayerCardCurrent"
      : next
        ? "a11y.today.prayerCardNext"
        : "a11y.today.prayerCard",
    { prayer: name, time: spoken }
  );

  // The state shows only as colour on screen, so the label carries it.
  const extra = athanOff ? t("a11y.today.athanOff") : yours?.spoken;
  const label = extra ? t("a11y.join", { first: stateLabel, second: extra }) : stateLabel;
  const frame = {
    ...CARD_FRAME,
    testID: prayerCardId(card.id),
    accessibilityLabel: label,
    minHeight: tall?.minHeight ?? CARD_FRAME.minHeight,
    paddingHorizontal: inset,
    flexDirection: stacked ? "column" : "row",
    alignItems: stacked ? "flex-start" : "center",
    justifyContent: tall ? "center" : undefined,
    backgroundColor: next ? "$accentSoft" : "$surfaceQuiet",
    style: next ? { boxShadow: glow } : undefined,
  } as const;
  const content = (
    <>
      <HighlightEdge radius={CARD_FRAME.borderRadius} />
      <Face
        card={card}
        name={name}
        figure={figure}
        period={period}
        layout={layout}
        snug={snug}
        yours={yours}
        lit={next}
        past={past}
        athanOff={athanOff}
        large={large}
      />
      {/* The bell-off already marks a silenced prayer. */}
      {mark && !athanOff ? (
        <Box testID={PRAYER_GRID_PART.MARK} {...HIDDEN_FROM_READER} marginStart="auto">
          <Icon as={mark} size={CARD_ICON_SIZE} color="$accent" />
        </Box>
      ) : null}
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
    </>
  );

  if (!onPress) {
    return (
      <Box accessible {...frame}>
        {content}
      </Box>
    );
  }

  return (
    <Pressable
      ref={self}
      onPress={() => onPress(self.current)}
      accessibilityHint={t("a11y.today.prayerCardHint")}
      accessibilityState={{ selected }}
      transition={press.transition}
      animateOnly={press.animateOnly}
      pressStyle={press.pressStyle}
      {...frame}>
      {content}
    </Pressable>
  );
};

/** A chosen card needs a press, which is what says it is chosen. */
type Choice =
  | {
      /** The prayer chosen on Today, ringed here and lit on the day's arc. */
      selected?: PrayerId;
      /** Gets the pressed card too, where reader focus returns after its sheet;
       * undefined for another place, whose prayers have no settings to open. */
      onSelect: ((id: PrayerId, opener: ViewInstance | null) => void) | undefined;
      mark?: never;
    }
  /** Cards to read, which open nothing; the leading one may carry a mark. */
  | { selected?: never; onSelect?: never; mark?: IconProps["as"] };

type Props = Choice & {
  /** Only the leading prayer's card, across the row, as a short preview. */
  nextOnly?: boolean;
  /** The leading card and the one before it; the day's first stands alone. */
  withPrevious?: boolean;
  /** A bar in the lit card, filling from the last prayer to the next. */
  progress?: boolean;
  /** Draws every prayer in one tall row at any text size; the caller has measured the room. */
  tall?: BigSky["cards"];
};

/** The day's prayers: two columns, or one row on a wide window outside a pane pair;
 * a lone last card spans and, at the base text size, joins both columns. */
export const PrayerGrid = ({
  selected,
  onSelect,
  mark,
  nextOnly = false,
  withPrevious = false,
  progress = false,
  tall,
}: Props) => {
  const { now, day, following, previous } = useCardDay();
  const cardText = usePrayerCardText();
  const yourTime = useYourTime();
  const device = useDeviceClass();
  const paired = use(PanePairedContext);
  const textSize = usePreferencesStore((state) => state.textSize);

  if (!day) return null;

  const { lead, cards, progress: share } = prayerCards(day, now, following, previous);
  const leadAt = cards.findIndex((card) => card.id === lead.id);
  const preview = withPrevious ? cards.slice(Math.max(leadAt - 1, 0), leadAt + 1) : [lead];
  const shown = nextOnly || withPrevious ? preview : cards;
  const alone = shown.length === 1;
  const columns = alone
    ? 1
    : tall
      ? shown.length
      : prayerGridColumns({ device, paired }, textSize, shown.length);

  return (
    <Grid columns={columns} gap={CARD_GRID_GAP}>
      {shown.map((card, index) => {
        const { name, figure, period, spoken } = cardText(card, day);
        return (
          <Grid.Item key={card.id} wide={alone || spansRow(index, shown.length, columns)}>
            <PrayerCardView
              card={card}
              name={name}
              figure={figure}
              period={period}
              spoken={spoken}
              selected={card.id === selected}
              layout={prayerCardLayout(index, shown.length, columns, textSize)}
              snug={paired}
              tall={tall}
              yours={yourTime?.(parseISO(card.time))}
              progress={progress ? share : null}
              mark={card.id === lead.id ? mark : undefined}
              onPress={onSelect && ((opener) => onSelect(card.id, opener))}
            />
          </Grid.Item>
        );
      })}
    </Grid>
  );
};
