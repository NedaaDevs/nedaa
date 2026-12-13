import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import SurahInfoCard from "@/components/quran/SurahInfoCard";
import { Actionsheet, ActionsheetContent } from "@/components/ui/actionsheet";
import { ErrorLine } from "@/components/ui/error-line";
import { TextAction } from "@/components/ui/text-action";
import { VStack } from "@/components/ui/vstack";
import type { QuranThemeType } from "@/enums/quran";
import { QuranContentDB } from "@/services/quran-content-db";
import { AppLogger } from "@/utils/appLogger";

const log = AppLogger.create("quran-engine");

// Where the surah's read from quran.db stands.
const READ = { WAITING: "waiting", READ: "read", FAILED: "failed" } as const;
type Read = (typeof READ)[keyof typeof READ];

type Props = {
  surah: number;
  quranTheme: QuranThemeType;
  onClose: () => void;
};

// The surah card once quran.db gives the surah; the failed-read line if not.
const EngineSurahSheet = ({ surah, quranTheme, onClose }: Props) => {
  const { t } = useTranslation();
  const [read, setRead] = useState<Read>(READ.WAITING);
  // Bumped by Try again to read quran.db once more.
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    const load = async () => {
      try {
        const meta = await QuranContentDB.getSurah(surah);
        if (!meta) throw new Error("no row");
        if (live) setRead(READ.READ);
      } catch (error) {
        if (live) setRead(READ.FAILED);
        log.w("Sheet", `Surah ${surah} not read: ${String(error)}`);
      }
    };
    void load();
    return () => {
      live = false;
    };
  }, [surah, attempt]);

  if (read === READ.READ) {
    return <SurahInfoCard surahNumber={surah} quranTheme={quranTheme} onClose={onClose} />;
  }
  // Nothing opens until the read answers; a failed one keeps its sheet open.
  if (read === READ.WAITING) return null;
  return (
    <Actionsheet isOpen onClose={onClose}>
      <ActionsheetContent>
        <VStack gap="$2" alignItems="flex-start">
          <ErrorLine message={t("quran.db.error")} announce />
          <TextAction label={t("quran.db.retry")} onPress={() => setAttempt((n) => n + 1)} />
        </VStack>
      </ActionsheetContent>
    </Actionsheet>
  );
};

export default EngineSurahSheet;
