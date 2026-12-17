import type { RefObject } from "react";
import type { HostInstance } from "react-native";

import { PlayerPanel, usePlayerPage, type PlayerPanelProps } from "@/components/audio/PlayerPanel";
import { Actionsheet, ActionsheetContent } from "@/components/ui/actionsheet";

type Props = Omit<PlayerPanelProps, "active" | "at" | "onClose"> & {
  isOpen: boolean;
  onClose: () => void;
  /** The page it shows, from the player that owns it; a sheet alone keeps its own. */
  at?: PlayerPanelProps["at"];
  /** Gets reader focus once the sheet closes: the control that opened it. */
  finalFocusRef?: RefObject<HostInstance | null>;
};

/** Every control of the audio that plays, Quran or Athkar, in a sheet. */
export const AudioPlayerSheet = ({ isOpen, onClose, at, finalFocusRef, ...player }: Props) => {
  const own = usePlayerPage();
  const page = at ?? own;
  // A closed sheet opens next on the player's own page.
  const close = () => {
    page.toPlayer();
    onClose();
  };
  return (
    <Actionsheet isOpen={isOpen} onClose={close} fitContent finalFocusRef={finalFocusRef}>
      <ActionsheetContent>
        <PlayerPanel {...player} at={page} active={isOpen} onClose={close} />
      </ActionsheetContent>
    </Actionsheet>
  );
};
