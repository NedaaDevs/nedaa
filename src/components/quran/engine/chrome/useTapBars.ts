import { useEffect, useEffectEvent, useRef, useState } from "react";

import { useScreenReader } from "@/hooks/useScreenReader";
import { useSteady } from "@/hooks/useSteady";
import {
  CHROME_HIDE_AFTER_MS,
  createArrival,
  createTapGate,
  ONE_FRAME_MS,
  shouldAutoHide,
  type Arrival,
  type PageTapHandler,
} from "@/utils/readerGestures";

/** How long the bars take to fade in or out. */
export const BARS_FADE_MS = 180;
/** The longest the bars may arrive: their fade and a frame. */
export const BARS_ARRIVAL_MS = BARS_FADE_MS + ONE_FRAME_MS;

/** What put the bars up, which decides how long they stay. */
const RAISED_BY = {
  /** A finger, or the reader as it opens: they leave after the wait. */
  TOUCH: "touch",
  /** Their button, called by name: they stay until closed. */
  NAME: "name",
} as const;
type RaisedBy = (typeof RAISED_BY)[keyof typeof RAISED_BY];

type TapBarsOptions = {
  /** The page in view; a turn restarts the wait. */
  page: number;
  /** A glide is playing, so no turn settles the page's taps. */
  gliding: boolean;
  /** A sheet the bars opened is up, so they stay. */
  sheetOpen: boolean;
  /** A finger holds a control on the bars, so they stay. */
  sliding?: boolean;
  /** Changes each time a control asks for a full wait again. */
  kept?: number;
  /** The bars show as the reader opens, then leave after the wait. */
  opensShown?: boolean;
};

export type TapBars = {
  /** The bars show: tapped or called up, or always with a screen reader. */
  shown: boolean;
  /** A screen reader is on, so the bars stay up for good. */
  held: boolean;
  /** The page's tap: shows the bars, or puts them away. */
  onTap: PageTapHandler;
  /** Shows the bars until they are closed. */
  call: () => void;
  /** Puts the bars away at once. */
  hide: () => void;
  arrival: Arrival;
};

/** Bars a tap shows and time hides; a screen reader keeps them up. */
export const useTapBars = ({
  page,
  gliding,
  sheetOpen,
  sliding = false,
  kept = 0,
  opensShown = false,
}: TapBarsOptions): TapBars => {
  const screenReader = useScreenReader();
  const [raisedBy, setRaisedBy] = useState<RaisedBy | null>(opensShown ? RAISED_BY.TOUCH : null);
  const [gate] = useState(() => createTapGate());
  const [arrival] = useState(() => createArrival(BARS_ARRIVAL_MS));
  useEffect(() => () => arrival.end(), [arrival]);

  // A turn by hand settles before a tap counts; a glide's turns do not, as a
  // tap is its only way back to Pause.
  const settledPage = useRef(page);
  const settleTurn = useEffectEvent(() => {
    if (settledPage.current === page) return;
    settledPage.current = page;
    if (gliding) return;
    gate.settle();
    arrival.end();
  });
  useEffect(() => {
    settleTurn();
  }, [page]);

  const hide = () => {
    arrival.end();
    setRaisedBy(null);
  };

  useEffect(() => {
    if (raisedBy !== RAISED_BY.TOUCH) return;
    const timer = setTimeout(() => {
      if (!shouldAutoHide({ sheetOpen, sliding, screenReader })) return;
      arrival.end();
      setRaisedBy(null);
    }, CHROME_HIDE_AFTER_MS);
    return () => clearTimeout(timer);
  }, [raisedBy, sheetOpen, sliding, screenReader, page, kept, arrival]);

  // A down while the bars arrive is meant for them, so it keeps them up.
  // Steady, so the pages it is handed to do not redraw with the bars.
  const onTap: PageTapHandler = useSteady((touch) => {
    if (screenReader || !gate.admit()) return;
    if (!raisedBy) {
      arrival.start(touch?.upAt);
      setRaisedBy(RAISED_BY.TOUCH);
    } else if (!arrival.meantForBars(touch?.downAt)) hide();
  });

  return {
    shown: raisedBy !== null || screenReader,
    held: screenReader,
    onTap,
    call: () => setRaisedBy(RAISED_BY.NAME),
    hide,
    arrival,
  };
};
