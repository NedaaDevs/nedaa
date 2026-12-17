import {
  useEffect,
  useEffectEvent,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
  type Ref,
} from "react";
import type { HostInstance } from "react-native";
import { useIsFocused } from "expo-router";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AudioPlayerBar } from "@/components/audio/AudioPlayerBar";
import { audioStateText } from "@/components/audio/AudioPlayerParts";
import { AudioPlayerSheet } from "@/components/audio/AudioPlayerSheet";
import { PlayerPanel, usePlayerPage } from "@/components/audio/PlayerPanel";
import { Box } from "@/components/ui/box";
import { useFootBarGutter } from "@/components/ui/screen-content";
import { useAudioPlayerView } from "@/hooks/useAudioPlayerView";
import type { AudioPlayerSection } from "@/types/audioPlayer";
import {
  AUDIO_PLAYER_PLACEMENT,
  AUDIO_SOURCE,
  type AudioControl,
  type AudioPlayerControlSize,
  type AudioPlayerPlacement,
} from "@/constants/AudioPlayer";
import { EXPANDED_WIDTH } from "@/constants/ExpandedWidth";
import { TAB_BAR_SIDE_GAP } from "@/constants/TabBar";

/** The bar's least gap above the screen's bottom edge, with no inset. */
const MIN_EDGE_GAP = 16;

type Props = {
  /** Leaves the Quran out, where the reader fills the screen. */
  hideQuran?: boolean;
  /**
   * For a mount at the screen's bottom edge: pads the bottom safe-area inset and
   * lines the bar up with the page's cards. Off over the tab bar, which keeps the
   * inset and sets the width.
   */
  padBottomInset?: boolean;
  /** The tray's row plays only the Quran, flush in the tray's card. */
  placement?: AudioPlayerPlacement;
  controlSize?: AudioPlayerControlSize;
  /** Controls its sheet leaves out; a running timer still shows. */
  hides?: readonly AudioControl[];
  /** Lets the screen open the sheet, as the bar's body does. */
  ref?: Ref<AudioPlayerHandle>;
  /** A host's own rows, last on the sheet's player page. */
  section?: AudioPlayerSection;
} & Partial<AudioPlayerHost>;

/**
 * What a host draws: the bar, the full player for a pane, each null while no
 * audio shows, and whether it shows. While the host draws the panel, the bar
 * and its sheet give way to it.
 */
export type AudioPlayerSlot = { bar: ReactNode; panel?: ReactElement | null; shows: boolean };

/** Where the player a reader reaches is: the bar, its sheet, or a host's pane. */
const SURFACE = { BAR: "bar", SHEET: "sheet", PANE: "pane" } as const;
type Surface = (typeof SURFACE)[keyof typeof SURFACE];

/** Tells the player while the host draws its panel. */
const DrawnPanel = ({
  onDrawn,
  children,
}: {
  onDrawn: (drawn: boolean) => void;
  children: ReactElement;
}) => {
  // Before the first paint, so the bar never shows beside the panel.
  useLayoutEffect(() => {
    onDrawn(true);
    return () => onDrawn(false);
  }, [onDrawn]);
  return children;
};

/**
 * A host draws the bar inside its own frame, and the panel in a pane where it
 * has one. The sheet stays with the player, so it stays open when that frame
 * goes away.
 */
export type AudioPlayerHost = {
  children: (slot: AudioPlayerSlot) => ReactNode;
  /** Hears each time the sheet opens or closes. */
  onOpenChange?: (open: boolean) => void;
};

/**
 * What a screen can do with its player: open says whether the sheet opened;
 * close does nothing while it is closed.
 */
export type AudioPlayerHandle = { open: () => boolean; close: () => void };

/** The one audio player: the bar over the tabs, its sheet, or a host's pane. */
export const AudioPlayer = ({
  hideQuran = false,
  padBottomInset = false,
  placement = AUDIO_PLAYER_PLACEMENT.DOCK,
  controlSize,
  hides,
  ref,
  section,
  children,
  onOpenChange,
}: Props) => {
  const inTray = placement === AUDIO_PLAYER_PLACEMENT.TRAY;
  const insets = useSafeAreaInsets();
  const footGutter = useFootBarGutter(TAB_BAR_SIDE_GAP);
  // A mount under a pushed screen stays mounted: only the front one speaks
  // and can be reached.
  const focused = useIsFocused();
  const view = useAudioPlayerView();
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  // The page the full player shows, kept here so the sheet and a pane share it.
  const at = usePlayerPage();
  // True while the host draws the panel: it stands in for the bar and the sheet.
  const [inPane, setInPane] = useState(false);
  // The bar control that opened the sheet; reader focus returns to it.
  const opener = useRef<HostInstance>(null);
  const quran = view?.source === AUDIO_SOURCE.QURAN;
  const shown = view !== null && (inTray ? quran : !(hideQuran && quran));
  // A playback session owns its open sheet and page.
  if (!shown) {
    if (open) setOpen(false);
    if (at.page !== null || at.hosted !== null) at.toPlayer();
  }
  // Opens only while the player shows; with no audio there is nothing to open.
  useImperativeHandle(
    ref,
    () => ({
      open: () => {
        if (shown) setOpen(true);
        return shown && !inPane;
      },
      close: () => setOpen(false),
    }),
    [shown, inPane]
  );
  // The sheet keeps its open state while the panel stands in for it, and
  // returns once the panel goes.
  const sheetOpen = open && !inPane;
  const report = useEffectEvent((value: boolean) => onOpenChange?.(value));
  useEffect(() => report(sheetOpen), [sheetOpen]);
  // One voice, in the surface a reader can reach: the pane while the host
  // draws it, else the sheet while it is open, else the bar. The voice that
  // takes over keeps what was already said.
  const voice = shown && focused ? audioStateText(view, t) : null;
  const surface: Surface = inPane ? SURFACE.PANE : sheetOpen ? SURFACE.SHEET : SURFACE.BAR;
  const [handoff, setHandoff] = useState<{ surface: Surface; said: string | null }>({
    surface,
    said: null,
  });
  if (handoff.surface !== surface) setHandoff({ surface, said: voice });
  else if (handoff.said !== null && handoff.said !== voice) setHandoff({ surface, said: null });
  const spoken = handoff.surface === surface && voice === handoff.said ? null : voice;

  const frame = (content: ReactNode) => (
    <Box
      accessibilityElementsHidden={!focused}
      importantForAccessibility={focused ? "auto" : "no-hide-descendants"}
      {...(!inTray && {
        // A page's bar keeps to the content column; the tray's card sets its own width.
        width: "100%",
        maxWidth: EXPANDED_WIDTH.COLUMN,
        alignSelf: "center",
        paddingHorizontal: padBottomInset ? footGutter : TAB_BAR_SIDE_GAP,
        paddingTop: "$2",
        paddingBottom: padBottomInset ? Math.max(insets.bottom, MIN_EDGE_GAP) : "$2",
      })}>
      {content}
    </Box>
  );
  const bar =
    shown && !inPane ? (
      <AudioPlayerBar
        view={view}
        onOpen={() => setOpen(true)}
        openerRef={opener}
        voice={surface === SURFACE.BAR ? spoken : null}
        quietTimer={sheetOpen || !focused}
        flush={inTray}
        controlSize={controlSize}
      />
    ) : null;
  const sheet =
    shown && !inPane ? (
      <AudioPlayerSheet
        view={view}
        at={at}
        isOpen={open}
        onClose={() => setOpen(false)}
        finalFocusRef={opener}
        controlSize={controlSize}
        voice={surface === SURFACE.SHEET ? spoken : null}
        hides={hides}
        section={section}
      />
    ) : null;
  const panel = shown ? (
    <DrawnPanel onDrawn={setInPane}>
      <PlayerPanel
        view={view}
        at={at}
        active={focused}
        controlSize={controlSize}
        voice={surface === SURFACE.PANE ? spoken : null}
        hides={hides}
        section={section}
      />
    </DrawnPanel>
  ) : null;

  if (children) {
    return (
      <>
        {children({ bar: bar && frame(bar), panel, shows: shown })}
        {sheet}
      </>
    );
  }
  if (!shown) return null;
  return frame(
    <>
      {bar}
      {sheet}
    </>
  );
};
