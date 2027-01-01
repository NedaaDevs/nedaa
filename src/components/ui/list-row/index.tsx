import type { ReactNode, Ref } from "react";
import type { ViewInstance } from "react-native";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { Check, ChevronLeft, ChevronRight, ExternalLink } from "lucide-react-native";

import { Badge } from "@/components/ui/badge";
import { Box } from "@/components/ui/box";
import { HStack, type HStackProps } from "@/components/ui/hstack";
import { Icon, type IconProps, type IconSize } from "@/components/ui/icon";
import { IconTile } from "@/components/ui/icon-tile";
import { useRestingSurface } from "@/components/ui/material/edge";
import { Pressable } from "@/components/ui/pressable";
import { usePressScale } from "@/components/ui/pressable/pressScale";
import { Text, type TextProps } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import { useRTL } from "@/contexts/RTLContext";
import { useEnlargedText } from "@/hooks/useTextScale";

export const LIST_ROW_VARIANT = {
  /** Stands alone on a screen, drawing its own edge. */
  CARD: "card",
  /** A row inside a panel or sheet that draws the edge for it. */
  PLAIN: "plain",
  /** A row in a list group, which draws the edge and the rules between. */
  GROUPED: "grouped",
} as const;
export type ListRowVariant = (typeof LIST_ROW_VARIANT)[keyof typeof LIST_ROW_VARIANT];

type VariantStyle = {
  frame: Pick<
    HStackProps,
    "minHeight" | "paddingHorizontal" | "paddingVertical" | "borderRadius" | "backgroundColor"
  >;
  /** The pressed look; unset keeps the pressable's own dim. */
  press?: Pick<HStackProps, "backgroundColor" | "opacity">;
  /** Draws the resting lift and lit edge of a card, which shrinks when pressed. */
  rests?: boolean;
  title: Pick<TextProps, "size" | "bold" | "fontWeight" | "typography">;
  status: Pick<TextProps, "size" | "fontWeight" | "typography">;
  icon: IconSize;
  /** The chevron's opacity; unset draws it at full. */
  chevronOpacity?: number;
};

/** Test ids for the row's parts. */
export const LIST_ROW_PART = {
  CHEVRON: "list-row-chevron",
  SELECTED: "list-row-selected",
} as const;

/** A list row's name and state: the name at 16/600, the state at 13/500. */
const ROW_TITLE = { size: "lg", fontWeight: "600", typography: "title" } as const;
const ROW_STATUS = { size: "helper", fontWeight: "500", typography: "helper" } as const;
/** The chevron recedes behind the row's text. */
const CHEVRON_QUIET = 0.7;

/** Each variant's frame and type, shared with rows that pick one of several. */
export const LIST_ROW_STYLE: Record<ListRowVariant, VariantStyle> = {
  [LIST_ROW_VARIANT.CARD]: {
    frame: {
      minHeight: "$14",
      paddingHorizontal: "$3.5",
      paddingVertical: "$2.5",
      borderRadius: "$card",
      backgroundColor: "$surfaceGlass",
    },
    rests: true,
    title: ROW_TITLE,
    status: ROW_STATUS,
    icon: "md",
    chevronOpacity: CHEVRON_QUIET,
  },
  [LIST_ROW_VARIANT.PLAIN]: {
    frame: {
      minHeight: "$14",
      paddingHorizontal: "$1",
      paddingVertical: "$1.5",
      backgroundColor: "transparent",
    },
    title: { size: "md", fontWeight: "600" },
    status: { size: "helper", typography: "helper" },
    icon: "lg",
  },
  [LIST_ROW_VARIANT.GROUPED]: {
    frame: {
      minHeight: "$14",
      paddingHorizontal: "$3.5",
      paddingVertical: "$2.5",
      backgroundColor: "transparent",
    },
    press: { backgroundColor: "$pressed", opacity: 1 },
    title: ROW_TITLE,
    status: ROW_STATUS,
    icon: "lg",
    chevronOpacity: CHEVRON_QUIET,
  },
};

/** An open row's tint and hint; it leads nowhere, so it has nothing to hint. */
export const selectedRowProps = (
  selected: boolean,
  hint: string | undefined
): Pick<HStackProps, "backgroundColor" | "accessibilityHint"> =>
  selected ? { backgroundColor: "$pressed" } : { accessibilityHint: hint };

/** A check, not the tint alone, marks the row whose page is open. */
export const SelectedMark = () => (
  <Box testID={LIST_ROW_PART.SELECTED}>
    <Icon as={Check} size="md" color="$fg" />
  </Box>
);

type BaseProps = {
  icon?: IconProps["as"];
  /** Sets the icon in the accent on a tinted tile; bare and muted otherwise. */
  tile?: boolean;
  title: string;
  /** The title as spoken, where its digits or signs would not read aloud. */
  spokenTitle?: string;
  /** Live state, read with the title; on a static row, the full text. */
  status?: string;
  /** The status as spoken, where its signs would not read aloud. */
  spokenStatus?: string;
  variant?: ListRowVariant;
};

/** A row with an action leads somewhere; one without states a fact. */
type Props = BaseProps &
  (
    | {
        onPress: () => void;
        /** A second action on a held press; the hint names it. */
        onLongPress?: () => void;
        hint?: string;
        /** Holds the row still, such as while the value it opens is saved. */
        disabled?: boolean;
        /** Whether the choice the row opens in place shows; unset otherwise. */
        expanded?: boolean;
        /** Work the row started is under way; screen readers say so. */
        busy?: boolean;
        /** The page this row opens shows beside its list now. */
        selected?: boolean;
        /** The row's view, so a sheet it opens can hand focus back to it. */
        ref?: Ref<ViewInstance>;
        /** The row's first layout, where a focus waits for its native view. */
        onLayout?: () => void;
        /** Names a page outside the app; the row reads as a link and points outward. */
        linkLabel?: string;
        /** The row's test id, where a flow presses it. */
        testID?: string;
        /** The status explains the row, so it wraps at every text size. */
        wrapStatus?: boolean;
        /** A short count or state at the end edge, read after the status. */
        value?: string;
        /** The value as spoken, where its digits would not read aloud. */
        spokenValue?: string;
        /** A short mark after the status, such as "New", read last. */
        tag?: string;
        /** A silent mark before the status, such as the playing bars. */
        statusMark?: ReactNode;
        item?: never;
        fullInk?: never;
        body?: never;
      }
    | {
        onPress?: never;
        onLongPress?: never;
        hint?: never;
        linkLabel?: never;
        disabled?: never;
        expanded?: never;
        busy?: never;
        selected?: never;
        ref?: never;
        onLayout?: never;
        testID?: never;
        wrapStatus?: never;
        value?: never;
        spokenValue?: never;
        tag?: never;
        statusMark?: never;
        /** One of a list's items: read once as title and status, heading nothing. */
        item?: boolean;
        /** The status is body text the muted ink is too faint for. */
        fullInk?: boolean;
        /** Drawn under the title, where one line of status is not enough. */
        body?: ReactNode;
      }
  );

/** A pressable row's name, with its tag said last as its own sentence. */
const rowLabel = (said: string, tag: string | undefined, t: TFunction) =>
  tag ? t("a11y.sentences", { first: said, second: tag }) : said;

/**
 * With `onPress`: a button with its name, its state now and a chevron onward.
 * Without: a statement headed by its title, the text in full, nothing to press.
 */
export const ListRow = ({
  icon,
  tile = false,
  title,
  spokenTitle,
  status,
  spokenStatus,
  hint,
  linkLabel,
  variant = LIST_ROW_VARIANT.CARD,
  onPress,
  onLongPress,
  disabled,
  expanded,
  busy,
  selected = false,
  ref,
  onLayout,
  testID,
  wrapStatus = false,
  value,
  spokenValue,
  tag,
  statusMark,
  item = false,
  fullInk = false,
  body,
}: Props) => {
  const { t } = useTranslation();
  const { isRTL } = useRTL();
  // Larger text cuts a one-line status short, so above the default it wraps.
  const enlarged = useEnlargedText();
  const style = LIST_ROW_STYLE[variant];
  const statusLines = wrapStatus || enlarged ? undefined : 1;
  const resting = useRestingSurface({ radius: style.frame.borderRadius });
  const lift = style.rests ? resting.lift : undefined;
  const edge = style.rests ? resting.edge : null;
  const scale = usePressScale();
  const leading =
    icon && tile ? (
      <IconTile icon={icon} />
    ) : icon ? (
      <Icon as={icon} size={style.icon} color="$muted" />
    ) : null;

  if (!onPress) {
    return (
      <HStack
        alignItems="flex-start"
        gap="$3"
        {...style.frame}
        style={lift}
        accessible={item}
        accessibilityLabel={
          !item
            ? undefined
            : status
              ? t("a11y.join", { first: spokenTitle ?? title, second: spokenStatus ?? status })
              : spokenTitle
        }>
        {edge}
        {leading}
        <VStack flex={1}>
          <Text
            {...style.title}
            color="$fg"
            accessibilityRole={item ? undefined : "header"}
            accessibilityLabel={item ? undefined : spokenTitle}>
            {title}
          </Text>
          {status ? (
            <Text {...style.status} color={fullInk ? "$fg" : "$muted"}>
              {status}
            </Text>
          ) : null}
          {body}
        </VStack>
      </HStack>
    );
  }

  return (
    <Pressable
      ref={ref}
      onLayout={onLayout}
      testID={testID}
      onPress={onPress}
      onLongPress={onLongPress}
      disabled={disabled}
      accessibilityState={
        expanded === undefined && !busy && !selected
          ? undefined
          : {
              ...(expanded === undefined ? {} : { expanded }),
              ...(busy ? { busy } : {}),
              ...(selected ? { selected } : {}),
            }
      }
      accessibilityRole={linkLabel ? "link" : undefined}
      accessibilityLabel={
        linkLabel ??
        rowLabel(
          [spokenStatus ?? status, spokenValue ?? value]
            .filter((part): part is string => Boolean(part))
            .reduce<string>(
              (first, second) => t("a11y.join", { first, second }),
              spokenTitle ?? title
            ),
          tag,
          t
        )
      }
      flexDirection="row"
      alignItems="center"
      gap="$3"
      {...style.frame}
      {...selectedRowProps(selected, hint)}
      {...(style.press && { pressStyle: style.press })}
      {...(style.rests && scale)}
      style={lift}>
      {edge}
      {leading}
      <VStack flex={1}>
        <Text {...style.title} color="$fg">
          {title}
        </Text>
        {tag ? (
          <HStack flexWrap="wrap" alignItems="center" columnGap="$2" rowGap="$1">
            {status ? (
              <Text {...style.status} color="$muted">
                {status}
              </Text>
            ) : null}
            <Badge size="sm">
              <Badge.Text>{tag}</Badge.Text>
            </Badge>
          </HStack>
        ) : status && statusMark ? (
          <HStack alignItems="center" gap="$1.5">
            {statusMark}
            <Text {...style.status} color="$muted" flexShrink={1} numberOfLines={statusLines}>
              {status}
            </Text>
          </HStack>
        ) : status ? (
          <Text {...style.status} color="$muted" numberOfLines={statusLines}>
            {status}
          </Text>
        ) : null}
      </VStack>
      {value ? (
        <Text size="label" fontWeight="500" color="$muted" numeric numberOfLines={1}>
          {value}
        </Text>
      ) : null}
      {selected ? (
        <SelectedMark />
      ) : (
        <Box testID={LIST_ROW_PART.CHEVRON} opacity={style.chevronOpacity}>
          <Icon
            as={linkLabel ? ExternalLink : isRTL ? ChevronLeft : ChevronRight}
            size="md"
            color="$muted"
          />
        </Box>
      )}
    </Pressable>
  );
};
