import { useRef, useState } from "react";
import type { HostInstance } from "react-native";
import { useTranslation } from "react-i18next";

import MushafCompareSheet from "@/components/quran/engine/settings/MushafCompareSheet";
import MushafPicture, { MUSHAF_PICTURE } from "@/components/quran/engine/settings/MushafPicture";
import { Button } from "@/components/ui/button";
import { ChoiceGroup, ChoiceRow } from "@/components/ui/choice-row";
import { Progress, ProgressFilledTrack } from "@/components/ui/progress";
import { Text } from "@/components/ui/text";
import { TextAction } from "@/components/ui/text-action";
import { VStack } from "@/components/ui/vstack";
import { ENGINE_MUSHAF_COPY } from "@/constants/EngineMushafs";
import { DownloadStatus } from "@/enums/quran";
import { type EngineMushafChoice, useEngineMushafs } from "@/hooks/useEngineMushafs";
import { useMushafDetail } from "@/hooks/useMushafDetail";

type DownloadFootProps = {
  choice: EngineMushafChoice;
  onResume: () => void;
  onPause: () => void;
};

/** The chosen mushaf's download: how far it is, and what stops or resumes it. */
const DownloadFoot = ({ choice, onResume, onPause }: DownloadFootProps) => {
  const { t } = useTranslation();
  const { status, progress } = choice.state;
  if (status === DownloadStatus.DOWNLOADING) {
    return (
      <VStack gap="$2">
        <Progress
          value={Math.round(progress * 100)}
          size="sm"
          accessible
          accessibilityLabel={t(ENGINE_MUSHAF_COPY[choice.mushaf].name)}>
          <ProgressFilledTrack />
        </Progress>
        <TextAction label={t("quran.download.pause")} onPress={onPause} />
      </VStack>
    );
  }
  const failed = status === DownloadStatus.ERROR;
  return (
    <TextAction
      label={t(failed ? "quran.download.retry" : "quran.download.resume")}
      onPress={onResume}
    />
  );
};

const UNDER_WAY: readonly DownloadStatus[] = [
  DownloadStatus.DOWNLOADING,
  DownloadStatus.PAUSED,
  DownloadStatus.ERROR,
];

/** The mushafs to read in, with a look at the same page in each. */
const MushafRow = () => {
  const { t } = useTranslation();
  const { mushafs, choose, pause } = useEngineMushafs();
  const detailOf = useMushafDetail(mushafs);
  const [comparing, setComparing] = useState(false);
  const compareLink = useRef<HostInstance>(null);
  const compare = t("quran.mushaf.compare");

  return (
    <VStack gap="$1">
      <ChoiceGroup label={t("quran.mushaf.title")}>
        {mushafs.map((choice) => {
          const { mushaf, chosen, state } = choice;
          return (
            <ChoiceRow
              key={mushaf}
              title={t(ENGINE_MUSHAF_COPY[mushaf].name)}
              subtitle={detailOf(choice)}
              selected={chosen}
              onPress={() => choose(mushaf)}
              leading={<MushafPicture mushaf={mushaf} kind={MUSHAF_PICTURE.PHRASE} />}
              footer={
                chosen && UNDER_WAY.includes(state.status) ? (
                  <DownloadFoot choice={choice} onResume={() => choose(mushaf)} onPause={pause} />
                ) : null
              }
            />
          );
        })}
      </ChoiceGroup>
      <Button
        ref={compareLink}
        intent="link"
        tone="accent"
        alignSelf="center"
        accessibilityLabel={compare}
        onPress={() => setComparing(true)}>
        <Text size="md" fontWeight="600" color="$accentText">
          {compare}
        </Text>
      </Button>
      <MushafCompareSheet
        mushafs={mushafs}
        choose={choose}
        open={comparing}
        finalFocus={compareLink}
        onClose={() => setComparing(false)}
      />
    </VStack>
  );
};

export default MushafRow;
