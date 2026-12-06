import { useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";

import { AUDIO_OUTPUT_KIND, type AudioOutputKind } from "@/constants/AudioEngine";
import { audioEngine } from "@/services/audio/audioEngine";
import { type AudioPlayerOutput } from "@/types/audioPlayer";

/** Outputs on another screen, which the status line names. */
const ELSEWHERE: ReadonlySet<AudioOutputKind> = new Set([
  AUDIO_OUTPUT_KIND.AIRPLAY,
  AUDIO_OUTPUT_KIND.SCREEN,
]);

// Where the sound plays, named once for the options row and the status line.
// The phone itself is This device; another screen wins over the phone.
export const useAudioOutput = (): AudioPlayerOutput => {
  const { t } = useTranslation();
  const outputs = useSyncExternalStore(audioEngine.onOutputs, audioEngine.outputs);

  // The system lists the output that plays first; a mirror may follow it.
  const output = outputs.find(({ kind }) => ELSEWHERE.has(kind)) ?? outputs[0];
  const onDevice = !output || output.kind === AUDIO_OUTPUT_KIND.DEVICE;
  return {
    name: onDevice ? t("audioPlayer.output.thisDevice") : output.name,
    elsewhere: !!output && ELSEWHERE.has(output.kind),
    ...(audioEngine.canPickOutput() && { onPick: audioEngine.pickOutput }),
  };
};
