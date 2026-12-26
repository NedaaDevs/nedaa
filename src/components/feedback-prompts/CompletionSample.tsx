import { View } from "react-native";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ReaderColumn } from "@/components/athkar/session/ReaderColumn";
import { SessionDone } from "@/components/athkar/session/SessionDone";
import { SkyBackground, SkyOccluder } from "@/components/ui/sky-background";
import { ATHKAR_TYPE } from "@/constants/Athkar";
import { useAthkarNextLine } from "@/hooks/useAthkarNextLine";

const SAMPLE_READ = 21;
const SAMPLE_STREAK = { days: 7, credited: true } as const;

type Props = {
  /** A collection's end has no streak and nothing to say about what is next. */
  daily: boolean;
  onClose: () => void;
};

/** The Athkar completion page on made-up numbers; nothing is counted. */
export const CompletionSample = ({ daily, onClose }: Props) => {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const next = useAthkarNextLine(ATHKAR_TYPE.MORNING);
  return (
    <SkyBackground>
      <View style={{ flex: 1, paddingTop: insets.top, paddingBottom: insets.bottom }}>
        <SkyOccluder column style={{ flex: 1 }}>
          <ReaderColumn flex={1}>
            <SessionDone
              front
              announce
              message={
                daily
                  ? t("athkar.session.done", { type: t("athkar.morning") })
                  : t("athkar.session.collectionDone")
              }
              next={daily ? next : undefined}
              streak={daily ? SAMPLE_STREAK : undefined}
              onSeeAll={onClose}
              onUndo={onClose}
              page={{ read: SAMPLE_READ, onDone: onClose }}
            />
          </ReaderColumn>
        </SkyOccluder>
      </View>
    </SkyBackground>
  );
};
