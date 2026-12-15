import { useTranslation } from "react-i18next";

import { LIST_ROW_VARIANT, ListRow } from "@/components/ui/list-row";
import { SwitchGroup } from "@/components/ui/switch-group";
import { VStack } from "@/components/ui/vstack";
import { useReaderReciterName } from "@/hooks/useReaderReciterName";
import { useQuranReaderStore } from "@/stores/quranReader";

type Props = {
  /** Opens the reciter chooser; without it the section has no reciter row. */
  onReciter?: () => void;
};

/** The reader's rows in the player sheet: page turns, then the reciter. */
export const ReaderListeningSection = ({ onReciter }: Props) => {
  const { t } = useTranslation();
  const followPages = useQuranReaderStore((s) => s.followPages);
  const setFollowPages = useQuranReaderStore((s) => s.setFollowPages);
  const reciterName = useReaderReciterName();
  return (
    <VStack>
      <SwitchGroup
        label={t("quran.listen.turnPages.title")}
        summary={t("quran.listen.turnPages.off")}
        value={followPages}
        onValueChange={setFollowPages}
      />
      {onReciter ? (
        <ListRow
          variant={LIST_ROW_VARIANT.PLAIN}
          title={t("quran.reader.reciter")}
          value={reciterName ?? undefined}
          hint={t("a11y.quran.listen.changeReciterHint")}
          onPress={onReciter}
        />
      ) : null}
    </VStack>
  );
};
