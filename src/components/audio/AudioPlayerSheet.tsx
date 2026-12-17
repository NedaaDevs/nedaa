import type { RefObject } from "react";
import type { HostInstance } from "react-native";

import { PlayerPanel, type PlayerPanelProps } from "@/components/audio/PlayerPanel";
import { Actionsheet, ActionsheetContent } from "@/components/ui/actionsheet";

type Props = Omit<PlayerPanelProps, "active" | "onClose"> & {
  isOpen: boolean;
  onClose: () => void;
  /** Gets reader focus once the sheet closes: the control that opened it. */
  finalFocusRef?: RefObject<HostInstance | null>;
};

/** Every control of the audio that plays, Quran or Athkar, in a sheet. */
export const AudioPlayerSheet = ({ isOpen, onClose, at, finalFocusRef, ...player }: Props) => {
  // A closed sheet opens next on the player's own page.
  const close = () => {
    at.toPlayer();
    onClose();
  };
  return (
    <Actionsheet isOpen={isOpen} onClose={close} fitContent finalFocusRef={finalFocusRef}>
      <ActionsheetContent>
        <PlayerPanel {...player} at={at} active={isOpen} onClose={close} />
      </ActionsheetContent>
    </Actionsheet>
  );
};
