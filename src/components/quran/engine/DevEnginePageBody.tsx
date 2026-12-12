import type { DressInfo, PageInfo } from "@quran.ws/qvp-react-native";
import { Paths, File } from "expo-file-system";
import { useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import EnginePageSizeChoice from "@/components/quran/engine/EnginePageSizeChoice";
import EnginePager from "@/components/quran/engine/EnginePager";
import EnginePaperFrame from "@/components/quran/engine/EnginePaperFrame";
import MushafOnPhoneRow from "@/components/quran/engine/settings/MushafOnPhoneRow";
import { Card } from "@/components/ui/card";
import { VStack } from "@/components/ui/vstack";
import { DownloadStatus, MushafVersion, QuranTheme, type QuranThemeType } from "@/enums/quran";
import { EnginePageSize } from "@/enums/quranReader";
import { useEngineData } from "@/hooks/useEngineData";
import { useEngineOrnaments } from "@/hooks/useEngineOrnaments";
import { useEnginePageSize } from "@/hooks/useEnginePageSize";
import { useEngineReaderLayout } from "@/hooks/useEngineReaderLayout";
import { useMeasuredFrame } from "@/hooks/useMeasuredFrame";
import { usePrefersDarkReader } from "@/hooks/useResolvedQuranTheme";
import { EngineData } from "@/services/quran-engine/engineData";
import { readerDress } from "@/utils/engineDress";
import { engineColorsFor, engineLookFor } from "@/utils/engineTheme";
import { ReaderLayoutMode } from "@/utils/readerSpread";
import { writeFileSync } from "@/utils/writeFileSync";
import { TOTAL_PAGES } from "@/constants/Quran";

// Default turns, the pause that lets the next page load, and the marks
// where the bench holds still so a script can read the app's memory.
const BENCH_TURNS = 40;
const BENCH_GAP_MS = 400;
const MARK_EVERY = 10;
const MARK_HOLD_MS = 5000;

// readyMs: mount to the first dressed page. turnMs: a turn to two frames later.
type Sample = {
  page: number;
  readyMs?: number;
  turnMs?: number;
  loadMs?: number;
  dressMs?: number;
};

const THEMES: readonly QuranThemeType[] = Object.values(QuranTheme);
const PAGE_SIZES: readonly EnginePageSize[] = Object.values(EnginePageSize);
const nedaaTheme = (night: boolean) => (night ? QuranTheme.NEDAA_DARK : QuranTheme.NEDAA_LIGHT);

const now = () => performance.now();
const nextFrame = () => new Promise<void>((done) => requestAnimationFrame(() => done()));
const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

// Developer builds: engine pages from one page on
// (?page=604&night=1&theme=dark&size=larger); &ask=1 reopens the first-open
// pick of a page size;
// &bench=1&turns=80 times the turns into Documents/engine-bench.json.
const DevEnginePageBody = () => {
  const params = useLocalSearchParams<{
    page?: string;
    night?: string;
    theme?: string;
    size?: string;
    ask?: string;
    bench?: string;
    turns?: string;
  }>();
  const insets = useSafeAreaInsets();
  const { frame, onLayout: onFrameLayout } = useMeasuredFrame();
  const layout = useEngineReaderLayout();
  const prefersDark = usePrefersDarkReader();
  const data = useEngineData();
  const installed = data.state.status === DownloadStatus.COMPLETE;
  const ornaments = useEngineOrnaments(installed);

  const start = Math.min(TOTAL_PAGES, Math.max(1, Math.trunc(Number(params.page)) || 1));
  const [page, setPage] = useState(start);
  const [startShown, setStartShown] = useState(start);
  if (startShown !== start) {
    setStartShown(start);
    setPage(start);
  }
  const night = params.night === "1" || prefersDark;
  const theme = THEMES.find((value) => value === params.theme) ?? nedaaTheme(night);
  const choice = useEnginePageSize(frame, { ask: params.ask === "1" });
  const pageSize = PAGE_SIZES.find((value) => value === params.size) ?? choice.pageSize;
  const { tone, scheme } = engineLookFor(theme);
  const colors = useMemo(() => engineColorsFor(theme), [theme]);
  const dress = useMemo(
    () => (ornaments ? readerDress(ornaments, colors.ornamentInk) : null),
    [ornaments, colors.ornamentInk]
  );

  const mountedAt = useRef(now());
  const loadedAt = useRef(new Map<number, number>());
  const samples = useRef<Sample[]>([]);
  const benched = useRef(false);
  const [firstReady, setFirstReady] = useState(false);

  const sampleFor = (p: number) => {
    let s = samples.current.find((x) => x.page === p);
    if (!s) {
      s = { page: p };
      samples.current.push(s);
    }
    return s;
  };

  const onPageLoad = useCallback((info: PageInfo) => {
    loadedAt.current.set(info.page, now());
    sampleFor(info.page).loadMs = info.loadMs;
  }, []);

  const onDressChanged = useCallback(
    (info: DressInfo | null) => {
      const at = loadedAt.current.get(page);
      if (info && at !== undefined) sampleFor(page).dressMs = now() - at;
      if (info && !firstReady) {
        sampleFor(page).readyMs = now() - mountedAt.current;
        setFirstReady(true);
      }
    },
    [page, firstReady]
  );

  useEffect(() => {
    if (params.bench !== "1" || !firstReady || benched.current) return;
    benched.current = true;
    void (async () => {
      const turns = Number(params.turns) || BENCH_TURNS;
      const mark = new File(Paths.document, "engine-bench-mark.txt");
      const hold = async (turn: number) => {
        writeFileSync(mark, String(turn));
        await wait(MARK_HOLD_MS);
      };
      await hold(0);
      // A spread turns two pages at a time; one step would stay on it.
      const step = layout.mode === ReaderLayoutMode.SPREAD ? 2 : 1;
      let p = start;
      // Stops before a turn that would pass the last page.
      for (let i = 0; i < turns && p + step <= TOTAL_PAGES; i += 1) {
        await wait(BENCH_GAP_MS);
        const t0 = now();
        p += step;
        setPage(p);
        await nextFrame();
        await nextFrame();
        sampleFor(p).turnMs = now() - t0;
        if ((i + 1) % MARK_EVERY === 0) await hold(i + 1);
      }
      const json = JSON.stringify(samples.current);
      writeFileSync(new File(Paths.document, "engine-bench.json"), json);
      console.log(`ENGINE_BENCH ${json}`);
    })();
  }, [params.bench, params.turns, firstReady, start, layout.mode]);

  if (!installed) {
    return (
      <VStack flex={1} paddingTop={insets.top + 16} paddingHorizontal="$4">
        <Card>
          <MushafOnPhoneRow
            status={data.state.status}
            progress={data.state.progress}
            sizeBytes={data.sizeBytes}
            spendsMobileData={data.spendsMobileData}
            offline={data.offline}
            resumesOnline={data.resumesOnline}
            download={data.download}
            pause={data.pause}
            remove={data.remove}
          />
        </Card>
      </VStack>
    );
  }

  return (
    <EnginePaperFrame color={colors.paperColor}>
      <VStack flex={1} onLayout={onFrameLayout}>
        {frame && choice.ready && (
          <EnginePager
            page={page}
            layout={layout}
            frame={frame}
            pageSize={pageSize}
            pageUri={EngineData.pageUri}
            wordsUri={EngineData.wordsUri}
            colors={colors}
            dress={dress}
            version={MushafVersion.V4}
            tone={tone}
            scheme={scheme}
            onPageChange={setPage}
            onPageLoad={onPageLoad}
            onDressChanged={onDressChanged}
          />
        )}
        {choice.asking && !params.size ? (
          <EnginePageSizeChoice
            value={choice.pageSize}
            onChange={choice.tryOut}
            onConfirm={choice.confirm}
          />
        ) : null}
      </VStack>
    </EnginePaperFrame>
  );
};

export default DevEnginePageBody;
