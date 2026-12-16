import {
  useEffect,
  useEffectEvent,
  useImperativeHandle,
  useRef,
  useState,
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

/** What a host draws: the bar, null while none shows, and whether it shows. */
export type AudioPlayerSlot = { bar: ReactNode; shows: boolean };

/**
 * A host draws the bar inside its own frame. The sheet stays with the
 * player, so it stays open when that frame goes away.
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

/** The one audio player: the bar over the tabs, and its sheet. */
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
  // The bar control that opened the sheet; reader focus returns to it.
  const opener = useRef<HostInstance>(null);
  const quran = view?.source === AUDIO_SOURCE.QURAN;
  const shown = view !== null && (inTray ? quran : !(hideQuran && quran));
  // A player that goes away closes its sheet, so the next one starts closed.
  if (!shown && open) setOpen(false);
  // Opens only while the player shows; with no audio there is nothing to open.
  useImperativeHandle(
    ref,
    () => ({
      open: () => {
        if (shown) setOpen(true);
        return shown;
      },
      close: () => setOpen(false),
    }),
    [shown]
  );
  const report = useEffectEvent((value: boolean) => onOpenChange?.(value));
  useEffect(() => report(open), [open]);
  // One voice, in the surface a reader can reach: the sheet while it is open,
  // the bar otherwise. The voice that takes over keeps what was already said.
  const voice = shown && focused ? audioStateText(view, t) : null;
  const [handoff, setHandoff] = useState<{ open: boolean; said: string | null }>({
    open,
    said: null,
  });
  if (handoff.open !== open) setHandoff({ open, said: voice });
  else if (handoff.said !== null && handoff.said !== voice) setHandoff({ open, said: null });
  const spoken = handoff.open === open && voice === handoff.said ? null : voice;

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
  const bar = shown ? (
    <AudioPlayerBar
      view={view}
      onOpen={() => setOpen(true)}
      openerRef={opener}
      voice={open ? null : spoken}
      quietTimer={open || !focused}
      flush={inTray}
      controlSize={controlSize}
    />
  ) : null;
  const sheet = shown ? (
    <AudioPlayerSheet
      view={view}
      isOpen={open}
      onClose={() => setOpen(false)}
      finalFocusRef={opener}
      controlSize={controlSize}
      voice={open ? spoken : null}
      hides={hides}
      section={section}
    />
  ) : null;

  if (children) {
    return (
      <>
        {children({ bar: bar && frame(bar), shows: shown })}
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
