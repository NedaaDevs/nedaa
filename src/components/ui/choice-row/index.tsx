import { createContext, use, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Check } from "lucide-react-native";

import { Box } from "@/components/ui/box";
import { Card } from "@/components/ui/card";
import { HStack } from "@/components/ui/hstack";
import { Icon } from "@/components/ui/icon";
import { ListGroup } from "@/components/ui/list-group";
import { LIST_ROW_STYLE, LIST_ROW_VARIANT } from "@/components/ui/list-row";
import { Pill } from "@/components/ui/pill";
import { Pressable } from "@/components/ui/pressable";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import { fontLanguageOf } from "@/constants/Fonts";
import { Face } from "@/components/ui/text/face";
import type { AppLocale } from "@/enums/app";

/** Test ids for the row's parts. */
export const CHOICE_ROW_PART = {
  CARD: "choice-row-card",
  CHECK: "choice-row-check",
  TICK: "choice-row-tick",
} as const;

/** Each row a card of its own, or the rows in one card with a rule between. */
export type ChoiceRowVariant = typeof LIST_ROW_VARIANT.CARD | typeof LIST_ROW_VARIANT.GROUPED;

/** A list card's surface. */
const CARD_SURFACE = {
  borderRadius: "$card",
  backgroundColor: "$surfaceGlass",
  // A clear edge at rest, so the chosen card's accent ring moves nothing.
  borderWidth: 1,
  borderColor: "transparent",
} as const;
/** A list card, tall enough for a 58pt swatch inside its padding. */
const CARD_INSET = {
  minHeight: 84,
  paddingHorizontal: "$2.5",
  paddingVertical: "$2.5",
} as const;
/** A pressed card keeps its full colour; `Card.Pressable` shrinks it. */
const PRESSED = { opacity: 1 } as const;
/** A row on a card with a footer: its wash keeps the card's corners. */
const FOOTED_CORNERS = { borderRadius: CARD_SURFACE.borderRadius } as const;
const CHECK_SIZE = 22;
const CHECK_EDGE = 1.5;
const TICK_SIZE = 13;
const TICK_STROKE = 2.2;
/** A disabled row's name and radio, as `Pressable` dims a disabled control. */
const DISABLED_OPACITY = 0.4;

/** A grouped row's frame and type; every variant sets its name and line so. */
const GROUPED_STYLE = LIST_ROW_STYLE[LIST_ROW_VARIANT.GROUPED];

type CheckProps = { selected: boolean; dimmed?: boolean; multiple?: boolean };

/** The row's mark: round for one choice of several, square for any number. */
export const ChoiceCheck = ({ selected, dimmed = false, multiple = false }: CheckProps) => (
  <Box
    testID={CHOICE_ROW_PART.CHECK}
    opacity={dimmed ? DISABLED_OPACITY : 1}
    width={CHECK_SIZE}
    height={CHECK_SIZE}
    borderRadius={multiple ? "$chip" : "$pill"}
    borderWidth={CHECK_EDGE}
    borderColor={selected ? "$accent" : "$muted"}
    backgroundColor={selected ? "$accent" : "transparent"}
    alignItems="center"
    justifyContent="center">
    {selected ? (
      <Box testID={CHOICE_ROW_PART.TICK}>
        <Icon as={Check} size={TICK_SIZE} color="$bg" strokeWidth={TICK_STROKE} />
      </Box>
    ) : null}
  </Box>
);

/** The group's variant, which each of its rows draws. */
const VariantContext = createContext<ChoiceRowVariant>(LIST_ROW_VARIANT.CARD);
/** Whether the group's rows can be chosen together. */
const MultipleContext = createContext(false);

/** Sets its text in the face of the given locale's script, if one is given. */
const SubtitleFace = ({ locale, children }: { locale?: AppLocale; children: ReactNode }) =>
  locale ? <Face language={fontLanguageOf(locale)}>{children}</Face> : children;

type Props = {
  title: string;
  subtitle?: string;
  /** The locale the subtitle is written in; it sets the subtitle's face. */
  subtitleLocale?: AppLocale;
  selected: boolean;
  onPress: () => void;
  /** Holds the row still and dims its name and radio; a pill stays clear. */
  disabled?: boolean;
  /** A short note after the title, at full strength; read with the title. */
  pill?: string;
  /** Drawn at the start of the row, such as a preview of the choice. */
  leading?: ReactNode;
  /** A short note on the row, such as the user's own setting; read last. */
  badge?: string;
  /**
   * Controls of the choice itself, on its card but outside the radio, where a
   * screen reader reaches them. Null keeps the place of one that comes and goes.
   * A card's alone: a grouped row draws none.
   */
  footer?: ReactNode;
  testID?: string;
};

/** One option of several: a radio, or a checkbox in a group of many choices. */
export const ChoiceRow = ({
  title,
  subtitle,
  subtitleLocale,
  selected,
  onPress,
  disabled = false,
  pill,
  leading,
  badge,
  footer,
  testID,
}: Props) => {
  const { t } = useTranslation();
  const grouped = use(VariantContext) === LIST_ROW_VARIANT.GROUPED;
  const multiple = use(MultipleContext);
  const footed = footer !== undefined && !grouped;
  // A row in a group lies flat on it, as one does on the card it shares with a
  // footer; a choice alone is a card of its own.
  const Frame = grouped || footed ? Pressable : Card.Pressable;
  const surface = {
    ...CARD_SURFACE,
    ...(selected && ({ backgroundColor: "$accentSoft", borderColor: "$accent" } as const)),
  };
  const titled = pill ? t("a11y.join", { first: title, second: pill }) : title;
  const named = subtitle ? t("a11y.join", { first: titled, second: subtitle }) : titled;
  const ink = disabled ? DISABLED_OPACITY : 1;

  const row = (
    <Frame
      testID={testID}
      onPress={disabled ? undefined : onPress}
      accessibilityRole={multiple ? "checkbox" : "radio"}
      accessibilityState={multiple ? { checked: selected, disabled } : { selected, disabled }}
      accessibilityLabel={badge ? t("a11y.join", { first: named, second: badge }) : named}
      flexDirection="row"
      alignItems="center"
      gap="$3"
      {...(grouped ? GROUPED_STYLE.frame : CARD_INSET)}
      {...(grouped && selected && { backgroundColor: "$accentSoft" })}
      {...(!grouped && (footed ? FOOTED_CORNERS : surface))}
      pressStyle={grouped || footed ? GROUPED_STYLE.press : PRESSED}>
      {leading}
      <VStack flex={1}>
        {pill ? (
          <HStack alignItems="center" flexWrap="wrap" gap="$2">
            <Text {...GROUPED_STYLE.title} color="$fg" opacity={ink}>
              {title}
            </Text>
            <Pill>{pill}</Pill>
          </HStack>
        ) : (
          <Text {...GROUPED_STYLE.title} color="$fg" opacity={ink}>
            {title}
          </Text>
        )}
        {subtitle ? (
          <SubtitleFace locale={subtitleLocale}>
            <Text {...GROUPED_STYLE.status} color="$muted" opacity={ink}>
              {subtitle}
            </Text>
          </SubtitleFace>
        ) : null}
        {badge ? (
          <VStack paddingTop="$1.5">
            <Pill alignSelf="flex-start">{badge}</Pill>
          </VStack>
        ) : null}
      </VStack>
      <ChoiceCheck selected={selected} dimmed={disabled} multiple={multiple} />
    </Frame>
  );
  if (!footed) return row;
  return (
    <Card testID={CHOICE_ROW_PART.CARD} {...surface} padding={0}>
      {row}
      {footer ? (
        <VStack paddingHorizontal="$2.5" paddingBottom="$2.5">
          {footer}
        </VStack>
      ) : null}
    </Card>
  );
};

type GroupProps = {
  label: string;
  variant?: ChoiceRowVariant;
  /** Grouped rows in one card; off when the parts bring their own cards. */
  framed?: boolean;
  /** Any number of the rows can be chosen. */
  multiple?: boolean;
  children: ReactNode;
};

/** The rows of one choice, read as a named group. */
export const ChoiceGroup = ({
  label,
  variant = LIST_ROW_VARIANT.CARD,
  framed = true,
  multiple = false,
  children,
}: GroupProps) => {
  const grouped = variant === LIST_ROW_VARIANT.GROUPED;
  return (
    <VariantContext value={variant}>
      <MultipleContext value={multiple}>
        <VStack
          accessibilityRole={multiple ? undefined : "radiogroup"}
          accessibilityLabel={label}
          gap={grouped && !framed ? "$section" : "$2"}>
          {grouped && framed ? <ListGroup>{children}</ListGroup> : children}
        </VStack>
      </MultipleContext>
    </VariantContext>
  );
};
