// Plugins
import { use, type ComponentProps } from "react";
import { useTranslation } from "react-i18next";
import { useRouter } from "expo-router";
import { getTokenValue } from "tamagui";

// Contexts
import { PanePairedContext } from "@/contexts/PaneWidthContext";
import { useRTL } from "@/contexts/RTLContext";

// Constants
import { findBackDestination, type BackDestination } from "@/constants/BackDestinations";

// Components
import { Box } from "@/components/ui/box";
import { HStack } from "@/components/ui/hstack";
import { VStack } from "@/components/ui/vstack";
import { Icon } from "@/components/ui/icon";
import { Text } from "@/components/ui/text";
import { Pressable } from "@/components/ui/pressable";
import { SCREEN_GUTTER, ScreenGutterContext, spaceWidth } from "@/components/ui/screen-content";
import { centredAt, EXPANDED_WIDTH } from "@/components/ui/expanded";
import { ListBesideContext, useBackBehind } from "@/components/ui/screen-header/useBackDestination";
import { BACK_LINK_START_MARGIN, BackLink } from "@/components/ui/screen-header/back-link";
import { TopChrome } from "@/components/ui/top-chrome";
import { useCountText } from "@/hooks/useRatioText";

// Icons
import { ChevronLeft, ChevronRight } from "lucide-react-native";

/**
 * `true` pops the stack. `fallback` pops, or opens that screen when nothing is
 * behind. `to` always opens it, because a tab screen pops to the first tab.
 */
type RoutedBack = true | { fallback: BackDestination } | { to: BackDestination };

/** A back the screen handles itself, to a place named by `name`, already translated. */
type ScreenHeaderOwnBack = { onPress: () => void; name: string };

type ScreenHeaderBack = RoutedBack | ScreenHeaderOwnBack;

const isOwnBack = (back: ScreenHeaderBack): back is ScreenHeaderOwnBack =>
  back !== true && "onPress" in back;

/** An icon control in the header; the caller translates every string. */
export type ScreenHeaderIconAction = {
  icon: ComponentProps<typeof Icon>["as"];
  /** What a reader says; with `text`, it starts with that text. */
  label: string;
  hint?: string;
  onPress: () => void;
};

/** An icon that may show a name beside it and a count after the name. */
export type ScreenHeaderAction = ScreenHeaderIconAction & {
  text?: string;
  /** Such as the surahs still downloading. */
  count?: number;
};

type SharedProps = {
  /** Display text; the caller translates it. */
  title: string;
  back?: ScreenHeaderBack;
};

/**
 * `stacked` sets a large title under a back link that names its destination.
 * `bar` centres a small title between the controls and has no room for a subtitle.
 */
type Props =
  | (SharedProps & {
      variant?: "stacked";
      subtitle?: string;
      /** In reading order, after back. */
      actions?: readonly ScreenHeaderAction[];
      /**
       * Whether the header takes the content column's width. Unset, it follows the
       * gutter: a sky screen's header heads its column, any other spans the window.
       */
      column?: boolean;
    })
  | (SharedProps & {
      variant: "bar";
      subtitle?: never;
      column?: never;
      /** Icons only: the bar keeps its two sides one width to centre the title. */
      actions?: readonly ScreenHeaderIconAction[];
    });

/** The count's pill: its height and its ring, in points. */
const COUNT_SIZE = 22;
const COUNT_RING = 1.5;

type BackPlan =
  { pop: true; destination?: BackDestination } | { pop: false; destination: BackDestination };

const planBack = (
  back: RoutedBack | undefined,
  behind: string | undefined
): BackPlan | undefined => {
  if (!back) return undefined;
  if (back !== true && "to" in back) return { pop: false, destination: back.to };
  if (behind) return { pop: true, destination: findBackDestination(behind) };
  if (back !== true) return { pop: false, destination: back.fallback };
  return undefined;
};

/** An icon, or an icon with its name and an optional count, on a 44 pt target. */
const ActionButton = ({ action }: { action: ScreenHeaderAction }) => {
  const countText = useCountText();
  return (
    <Pressable
      onPress={action.onPress}
      accessibilityLabel={action.label}
      accessibilityHint={action.hint}
      alignItems="center"
      justifyContent="center"
      {...(action.text && { flexDirection: "row", gap: "$1.5", paddingHorizontal: "$3" })}>
      <Icon as={action.icon} size="lg" color="$accent" />
      {action.text && (
        <Text size="md" fontWeight="600" color="$accentText">
          {action.text}
        </Text>
      )}
      {action.count !== undefined && (
        <Box
          minWidth={COUNT_SIZE}
          minHeight={COUNT_SIZE}
          paddingHorizontal="$1.5"
          borderRadius="$pill"
          borderWidth={COUNT_RING}
          borderColor="$accentText"
          alignItems="center"
          justifyContent="center">
          <Text size="xs" fontWeight="600" color="$accentText" fontVariant={["tabular-nums"]} glyph>
            {countText(action.count)}
          </Text>
        </Box>
      )}
    </Pressable>
  );
};

/** Test ids for the header's parts. */
export const SCREEN_HEADER_TEST_ID = { ACTIONS: "screen-header-actions" } as const;

export const ScreenHeader = ({
  title,
  subtitle,
  back,
  actions = [],
  variant = "stacked",
  column,
}: Props) => {
  const router = useRouter();
  const { t } = useTranslation();
  const { isRTL } = useRTL();
  const { path: behind, heldTitle, pops } = useBackBehind();
  const listBeside = use(ListBesideContext);
  const gutter = use(ScreenGutterContext);
  const paired = use(PanePairedContext);
  const own = back !== undefined && isOwnBack(back) ? back : undefined;
  const planned = back !== undefined && !isOwnBack(back) ? planBack(back, behind) : undefined;
  // The list this page belongs to shows beside it, so back has nowhere to lead.
  const plan = planned?.destination?.route === listBeside ? undefined : planned;
  const hasBack = Boolean(plan ?? own);

  // Back points to the start edge.
  const Chevron = isRTL ? ChevronRight : ChevronLeft;
  // A screen named by the person, such as a collection, is named by its own title.
  const behindName = plan?.pop ? heldTitle : undefined;
  const destinationName =
    own?.name ?? behindName ?? (plan?.destination ? t(plan.destination.title) : undefined);
  const backLabel = destinationName
    ? t("a11y.backTo", { screen: destinationName })
    : t("a11y.back");

  const handleBack = () => {
    if (own) return own.onPress();
    if (!plan) return;
    if (plan.pop && pops > 1) router.dismiss(pops);
    else if (plan.pop) router.back();
    else router.navigate(plan.destination.href);
  };

  // Keyed by place: a label may carry a live count, and a remount drops focus.
  const buttons = actions.map((action, index) => <ActionButton key={index} action={action} />);
  const actionRow = actions.length > 0 && (
    <HStack alignItems="center" gap="$0.5">
      {buttons}
    </HStack>
  );

  // The bar is window chrome: its controls sit at the window's edges.
  if (variant === "bar") {
    // Both sides take the widest side's width, so the title sits in the centre.
    const side = Math.max(1, actions.length) * getTokenValue("$target", "size");
    return (
      <TopChrome alignItems="center" gutter="$stack" paddingVertical="$tight" keepCentred>
        <Box width={side}>
          {hasBack && (
            <Pressable
              onPress={handleBack}
              accessibilityLabel={backLabel}
              alignItems="center"
              justifyContent="center">
              <Icon as={Chevron} size="lg" color="$accent" />
            </Pressable>
          )}
        </Box>
        <Text
          flex={1}
          textAlign="center"
          size="lg"
          bold
          typography="title"
          color="$fg"
          accessibilityRole="header">
          {title}
        </Text>
        <HStack width={side} justifyContent="flex-end">
          {buttons}
        </HStack>
      </TopChrome>
    );
  }

  const capped = column ?? gutter === SCREEN_GUTTER;

  return (
    <VStack
      gap="$0.5"
      paddingHorizontal={gutter}
      paddingTop="$1"
      paddingBottom="$3.5"
      {...(capped ? centredAt(EXPANDED_WIDTH.COLUMN) : undefined)}>
      {/* Beside another pane the top row stays, empty or not, so the titles line up. */}
      {(hasBack || actionRow || paired) && (
        <TopChrome
          alignItems="center"
          minHeight="$target"
          startOverhang={hasBack ? -spaceWidth(BACK_LINK_START_MARGIN) : 0}>
          {hasBack && <BackLink onPress={handleBack} label={backLabel} name={destinationName} />}
          {/* The back name gives way to the actions, never the reverse. */}
          {actionRow && (
            <Box testID={SCREEN_HEADER_TEST_ID.ACTIONS} marginStart="auto" flexShrink={0}>
              {actionRow}
            </Box>
          )}
        </TopChrome>
      )}
      <Text size="4xl" bold typography="title" color="$fg" accessibilityRole="header">
        {title}
      </Text>
      {subtitle && (
        <Text size="sm" typography="helper" color="$mutedSky">
          {subtitle}
        </Text>
      )}
    </VStack>
  );
};
