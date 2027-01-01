import { useRef, useState } from "react";
import type { HostInstance } from "react-native";
import { useTranslation } from "react-i18next";

import EngineDownloadControls from "@/components/quran/engine/settings/EngineDownloadControls";
import MushafCompareSheet from "@/components/quran/engine/settings/MushafCompareSheet";
import MushafPicture, { MUSHAF_PICTURE } from "@/components/quran/engine/settings/MushafPicture";
import { Button } from "@/components/ui/button";
import { ChoiceGroup, ChoiceRow } from "@/components/ui/choice-row";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import { ENGINE_MUSHAF_COPY } from "@/constants/EngineMushafs";
import { DownloadStatus } from "@/enums/quran";
import { useEngineMushafs } from "@/hooks/useEngineMushafs";
import { useMushafDetail } from "@/hooks/useMushafDetail";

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
          const { mushaf, chosen, state, sizeBytes } = choice;
          const { status, progress } = state;
          const name = t(ENGINE_MUSHAF_COPY[mushaf].name);
          return (
            <ChoiceRow
              key={mushaf}
              title={name}
              subtitle={detailOf(choice)}
              selected={chosen}
              onPress={() => choose(mushaf)}
              leading={<MushafPicture mushaf={mushaf} kind={MUSHAF_PICTURE.PHRASE} />}
              footer={
                chosen && status !== DownloadStatus.COMPLETE ? (
                  <EngineDownloadControls
                    name={name}
                    status={status}
                    progress={progress}
                    sizeBytes={sizeBytes}
                    start={() => choose(mushaf)}
                    pause={pause}
                  />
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
