import {
  type Ref,
  type RefObject,
  useEffect,
  useEffectEvent,
  useImperativeHandle,
  useState,
} from "react";

import type { AudioPlayerHandle } from "@/components/audio/AudioPlayer";
import { ReaderReciterSheet } from "@/components/quran/ReaderReciterSheet";
import { useSheetLayerUp } from "@/components/ui/actionsheet/cover";
import { ReciterHandoff } from "@/enums/quranReader";

/** What the reader's rows can ask of the choice. */
export type ReaderReciterChoiceHandle = { choose: () => void };

type Props = {
  ref?: Ref<ReaderReciterChoiceHandle>;
  player: RefObject<AudioPlayerHandle | null>;
  /** An ayah's sheet is open on the page. */
  ayahSheet?: boolean;
  /** Hears when a hand-off starts and when it ends. */
  onActiveChange?: (active: boolean) => void;
};

/** The reader's reciter chooser from the player: the player closes, the
 * chooser opens, and once it closes the player opens again. */
export const ReaderReciterChoice = ({ ref, player, ayahSheet = false, onActiveChange }: Props) => {
  const [step, setStep] = useState<ReciterHandoff>(ReciterHandoff.IDLE);
  // An ayah's sheet means the reader moved on: the hand-off ends there.
  if (ayahSheet && (step === ReciterHandoff.TO_CHOOSER || step === ReciterHandoff.TO_PLAYER)) {
    setStep(ReciterHandoff.IDLE);
  }
  // Each sheet opens once the last one has left, so two never stack.
  const sheetUp = useSheetLayerUp();
  if (step === ReciterHandoff.TO_CHOOSER && !sheetUp) setStep(ReciterHandoff.CHOOSER);

  // The player opens again once the chooser has left; each count is one open.
  const [reopens, setReopens] = useState(0);
  if (step === ReciterHandoff.TO_PLAYER && !sheetUp) {
    setStep(ReciterHandoff.IDLE);
    setReopens((count) => count + 1);
  }
  useEffect(() => {
    if (reopens > 0) player.current?.open();
  }, [reopens, player]);

  const active = step !== ReciterHandoff.IDLE;
  const report = useEffectEvent((value: boolean) => onActiveChange?.(value));
  useEffect(() => report(active), [active]);
  useEffect(() => () => report(false), []);

  useImperativeHandle(
    ref,
    () => ({
      choose: () => {
        player.current?.close();
        setStep(ReciterHandoff.TO_CHOOSER);
      },
    }),
    [player]
  );

  return (
    <ReaderReciterSheet
      isOpen={step === ReciterHandoff.CHOOSER}
      onClose={() => setStep(ReciterHandoff.TO_PLAYER)}
    />
  );
};
