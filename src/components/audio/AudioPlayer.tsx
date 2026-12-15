import { useRef, useState } from "react";
import type { HostInstance } from "react-native";
import { useIsFocused } from "expo-router";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AudioPlayerBar } from "@/components/audio/AudioPlayerBar";
import { audioStateText } from "@/components/audio/AudioPlayerParts";
import { AudioPlayerSheet } from "@/components/audio/AudioPlayerSheet";
import { Box } from "@/components/ui/box";
import { useAudioPlayerView } from "@/hooks/useAudioPlayerView";
import { AUDIO_SOURCE } from "@/constants/AudioPlayer";

/** The bar's least gap above the screen's bottom edge, with no inset. */
const MIN_EDGE_GAP = 16;

type Props = {
  /** Leaves the Quran out, where the reader fills the screen. */
  hideQuran?: boolean;
  /**
   * Pads the bottom safe-area inset, for a mount at the screen's bottom
   * edge; off when the tab bar below already keeps it.
   */
  padBottomInset?: boolean;
  /** Leaves out Speed at normal and the Timer while none runs. */
  hideSpeedAndTimer?: boolean;
};

/** The one audio player: the bar over the tabs, and its sheet. */
export const AudioPlayer = ({
  hideQuran = false,
  padBottomInset = false,
  hideSpeedAndTimer = false,
}: Props) => {
  const insets = useSafeAreaInsets();
  // A mount under a pushed screen stays mounted: only the front one speaks
  // and can be reached.
  const focused = useIsFocused();
  const view = useAudioPlayerView();
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  // The bar control that opened the sheet; reader focus returns to it.
  const opener = useRef<HostInstance>(null);
  const shown = view !== null && !(hideQuran && view.source === AUDIO_SOURCE.QURAN);
  // A player that goes away closes its sheet, so the next one starts closed.
  if (!shown && open) setOpen(false);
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
  if (!shown) return null;

  return (
    <Box
      accessibilityElementsHidden={!focused}
      importantForAccessibility={focused ? "auto" : "no-hide-descendants"}
      paddingHorizontal="$3.5"
      paddingTop="$2"
      paddingBottom={padBottomInset ? Math.max(insets.bottom, MIN_EDGE_GAP) : "$2"}>
      <AudioPlayerBar
        view={view}
        onOpen={() => setOpen(true)}
        openerRef={opener}
        voice={open ? null : spoken}
        quietTimer={open || !focused}
      />
      <AudioPlayerSheet
        view={view}
        isOpen={open}
        onClose={() => setOpen(false)}
        finalFocusRef={opener}
        voice={open ? spoken : null}
        hideSpeedAndTimer={hideSpeedAndTimer}
      />
    </Box>
  );
};
