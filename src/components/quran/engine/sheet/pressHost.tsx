import {
  createContext,
  use,
  useCallback,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createStore, useStore } from "zustand";

import { PaperTheme } from "@/components/quran/engine/PaperTheme";
import type { PagePress } from "@/components/quran/engine/sheet/pagePress";
import type { QuranThemeType } from "@/enums/quran";
import { PageSide } from "@/enums/quranReader";

/** A long-press whose sheet is open, numbered so each press is its own. */
type HeldPress = { n: number; page: number; press: PagePress };

type PressState = {
  held: HeldPress | null;
  hold: (page: number, press: PagePress) => void;
  /** Clears only the numbered press, never one that replaced it. */
  drop: (n: number) => void;
};

// A store, so a press draws again only the page it is on.
const createPressStore = () => {
  let count = 0;
  return createStore<PressState>()((set) => ({
    held: null,
    hold: (page, press) => set({ held: { n: ++count, page, press } }),
    drop: (n) => set((was) => (was.held?.n === n ? { held: null } : was)),
  }));
};

type Drawn = { n: number; quranTheme: QuranThemeType; sheet: ReactNode };

type PressHostValue = {
  store: ReturnType<typeof createPressStore>;
  /** Draws a press's sheet over the reader; returns its page's leave. */
  draw: (drawn: Drawn) => () => void;
};

const PressHostContext = createContext<PressHostValue | null>(null);

/** The side of a spread the pressed page is on, for its sheet. */
export const PressedSideContext = createContext<PageSide>(PageSide.SINGLE);

/** The press a page holds: the reader's under a host, else the page's own. */
export const usePagePress = (page: number) => {
  const [own] = useState(createPressStore);
  const store = use(PressHostContext)?.store ?? own;
  const mine = useStore(store, ({ held }) => (held?.page === page ? held : null));
  const { hold, drop } = store.getState();
  const setPress = useCallback((press: PagePress) => hold(page, press), [hold, page]);
  const n = mine?.n;
  const close = useCallback(() => {
    if (n !== undefined) drop(n);
  }, [drop, n]);
  return { press: mine?.press ?? null, pressKey: n, setPress, close };
};

/**
 * Keeps a pressed ayah's sheet above the pages: a fold lays them out afresh,
 * which would close a sheet a page drew.
 */
export const PressHost = ({ page, children }: { page: number; children: ReactNode }) => {
  const [store] = useState(createPressStore);
  const held = useStore(store, (s) => s.held);
  const [drawn, setDrawn] = useState<Drawn | null>(null);
  const pagesOn = useRef(0);
  const draw = useCallback((next: Drawn) => {
    pagesOn.current++;
    setDrawn(next);
    return () => {
      pagesOn.current--;
    };
  }, []);
  // A reader gone to another page leaves a sheet whose page is off behind.
  const leaveSheet = useEffectEvent(() => {
    if (held && pagesOn.current === 0) store.getState().drop(held.n);
  });
  useEffect(() => leaveSheet(), [page]);
  const value = useMemo(() => ({ store, draw }), [store, draw]);
  return (
    <PressHostContext value={value}>
      {children}
      {held && drawn?.n === held.n ? (
        <PaperTheme key={held.n} quranTheme={drawn.quranTheme}>
          {drawn.sheet}
        </PaperTheme>
      ) : null}
    </PressHostContext>
  );
};

type PressedSheetProps = {
  n: number;
  press: PagePress;
  quranTheme: QuranThemeType;
  side: PageSide;
  onClose: () => void;
  render: (press: PagePress, quranTheme: QuranThemeType, close: () => void) => ReactNode;
};

/** A page's pressed sheet: handed to the host, or drawn here without one. */
export const PressedSheet = ({
  n,
  press,
  quranTheme,
  side,
  onClose,
  render,
}: PressedSheetProps) => {
  const draw = use(PressHostContext)?.draw;
  const sheet = useMemo(
    () => (
      <PressedSideContext value={side}>{render(press, quranTheme, onClose)}</PressedSideContext>
    ),
    [side, render, press, quranTheme, onClose]
  );
  useEffect(() => draw?.({ n, quranTheme, sheet }), [draw, n, quranTheme, sheet]);
  return draw ? null : sheet;
};
