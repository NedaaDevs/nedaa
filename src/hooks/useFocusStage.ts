import { useEffect, useRef, useState } from "react";
import { type AccessibilityActionEvent } from "react-native";
import { useTranslation } from "react-i18next";

import type { AthkarFocusProps } from "@/components/athkar/looks/types";
import { signedCount } from "@/components/athkar/session/FocusHint";
import { A11Y_ACTION } from "@/constants/Accessibility";
import { ATHKAR_TIER, FOCUS_SIZES, type FocusSizes } from "@/constants/AthkarLarge";
import { FOCUS_ACTION, FOCUS_TIMING, STEP, type StepDirection } from "@/constants/AthkarFocus";
import { useRTL } from "@/contexts/RTLContext";
import type { AthkarSession } from "@/hooks/useAthkarSession";
import { useAthkarLarge } from "@/hooks/useAthkarLarge";
import { useChangeOnly } from "@/hooks/useChangeOnly";
import { useDhikrText } from "@/hooks/useDhikrText";
import { useFocusGesture, type FocusGesture, type TouchZone } from "@/hooks/useFocusGesture";
import { usePaneWidth } from "@/hooks/usePaneLayout";
import { useCountText, useRatioText } from "@/hooks/useRatioText";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { COUNT_CHANGE } from "@/utils/countFeedback";
import type { AthkarLarge } from "@/utils/athkarLarge";
import { holdAmount } from "@/utils/focusGesture";

/** True for `ms` after each change of `token`; false until the first one. */
const useShownAfterChange = (token: number, ms: number): boolean => {
  const [state, setState] = useState({ token, shown: false });
  if (state.token !== token) setState({ token, shown: true });
  useEffect(() => {
    if (!state.shown) return;
    const timer = setTimeout(() => setState((now) => ({ ...now, shown: false })), ms);
    return () => clearTimeout(timer);
  }, [state, ms]);
  return state.shown;
};

/** One Focus stage's state and rules, for a look to draw. */
type FocusActionName =
  typeof A11Y_ACTION.ACTIVATE | (typeof FOCUS_ACTION)[keyof typeof FOCUS_ACTION];

export type FocusStage = {
  session: AthkarSession;
  current: NonNullable<AthkarSession["current"]>;
  /** The current dhikr's place in the session. */
  place: number;
  count: number;
  target: number;
  canUndo: boolean;
  gesture: FocusGesture;
  /** The large layout, or null for the phone's. */
  large: AthkarLarge | null;
  sizes: FocusSizes;
  /** The width the dhikr pages across. */
  width: number;
  isRTL: boolean;
  reduceMotion: boolean;
  /** The first-visit hint is drawn, until the first move to another dhikr. */
  hintVisible: boolean;
  hinting: boolean;
  /** The moves the hint marks: those open from the place Focus opened on. */
  hintSides: AthkarSession["canStep"];
  /** Taps counted so far; each one landed at the gesture's point. */
  taps: number;
  /** The session position shows: after a move, and at an edge. */
  placeVisible: boolean;
  /** The place as drawn, such as "3 / 18". */
  figures: string;
  countText: string;
  targetText: string;
  /** The line under the number, such as "of 33". */
  targetLine: string;
  /** What a release would add or take, such as "+10"; null draws none. */
  change: string | null;
  /** The line that replaces the hint; null draws none. */
  statusLine: string | null;
  /** Each measured text is taller than its space, by text key. */
  tall: Readonly<Record<string, boolean>>;
  onTall: (textId: string, tall: boolean) => void;
  /** The room held free under a count that stands below the dhikr; a tall text takes it. */
  under: number;
  /** Where the text sits on the surface. */
  onTextZone: (zone: TouchZone) => void;
  /** The surface as a screen reader meets it. */
  label: string;
  hint: string | undefined;
  actions: { name: FocusActionName; label?: string }[];
  act: (event: AccessibilityActionEvent) => void;
  /** Lines to speak as they change. */
  spoken: { change: string | null; edge: string | null };
};

type Options = Pick<AthkarFocusProps, "session" | "hintSeen" | "onHintSeen" | "onStep">;

type Opened = { place: number; sides: AthkarSession["canStep"] };
const NO_SIDES: AthkarSession["canStep"] = { previous: false, next: false };

/** The place and count last drawn, and what was said for them. */
type Said = { place: number; count: number; line: string | null };

/** The Focus stage every look draws: one touch surface, one dhikr, its count. */
export const useFocusStage = ({
  session,
  hintSeen,
  onHintSeen,
  onStep,
}: Options): FocusStage | null => {
  const { t } = useTranslation();
  const { isRTL } = useRTL();
  const large = useAthkarLarge();
  const frame = usePaneWidth();
  const width = large?.pager ?? frame;
  const reduceMotion = useReducedMotion();
  const countText = useCountText();
  const ratioText = useRatioText();
  const { words, showTranslation } = useDhikrText();

  const { current, index, items } = session;
  const place = index ?? 0;
  const count = current?.count ?? 0;
  const target = current?.target ?? 0;
  // Audio that owns the count closes the tap, the hold and the undo.
  const locked = current?.audioOwnsCount ?? false;
  const { canTap } = session;
  const canUndo = !locked && session.canUndo;
  const room = locked ? 0 : holdAmount(count, target);

  // The hint is drawn on a first visit only, until the first move to another dhikr.
  const [hinting] = useState(!hintSeen);
  // The place Focus opened on and the moves open from it, once it has one.
  const [opened, setOpened] = useState<Opened | null>(null);
  if (opened === null && current) setOpened({ place, sides: session.canStep });
  const [moved, setMoved] = useState(false);
  if (!moved && opened !== null && place !== opened.place) setMoved(true);
  const told = useRef(false);
  const [taps, setTaps] = useState(0);
  const [edgeTry, setEdgeTry] = useState<{ by: StepDirection; place: number } | null>(null);
  // The line belongs to the place it was tried on, and goes with it.
  if (edgeTry && edgeTry.place !== place) setEdgeTry(null);
  const edge = edgeTry?.place === place ? edgeTry : null;
  const [tall, setTall] = useState<Readonly<Record<string, boolean>>>({});
  // Texts that took the room under the count, by text and tier. Never taken out: the
  // room makes such a text fit, and giving it back would make it tall again.
  const [crowded, setCrowded] = useState<Readonly<Record<string, boolean>>>({});
  const lift = large && !large.beside ? large.under : 0;
  const crowdKey = (textId: string) => `${textId}:${large?.tier}`;
  const [textZone, setTextZone] = useState<TouchZone | null>(null);
  const placeShown = useShownAfterChange(place, FOCUS_TIMING.POSITION_MS);

  useEffect(() => {
    if (!edgeTry) return;
    const timer = setTimeout(() => setEdgeTry(null), FOCUS_TIMING.EDGE_MESSAGE_MS);
    return () => clearTimeout(timer);
  }, [edgeTry]);

  useEffect(() => {
    if (!moved || !hinting || told.current) return;
    told.current = true;
    onHintSeen();
  }, [moved, hinting, onHintSeen]);

  // Text not yet measured holds its zone: a drag down there is no undo.
  const fits = current ? tall[current.textId] === false : true;
  const gesture = useFocusGesture({
    index: place,
    width,
    rtl: isRTL,
    reduceMotion,
    canPrevious: session.canStep.previous,
    canNext: session.canStep.next,
    canTap,
    canUndo,
    holdRoom: room,
    left: target - count,
    arrivals: session.arrivals,
    scrollZone: fits ? null : textZone,
    onTap: () => {
      setTaps((n) => n + 1);
      session.add();
    },
    onStep,
    // A new object each time, so a second try restarts the line's time.
    onEdge: (by) => setEdgeTry({ by, place }),
    onUndo: session.undo,
    onHold: session.addMany,
  });

  const placeLine = t("athkar.audio.thikrProgress", {
    current: countText(place + 1),
    total: countText(items.length),
  });
  const counted = t("a11y.athkar.cardProgress", {
    current: countText(count),
    total: countText(target),
  });
  const audioCounts = t("athkar.session.audioCounts");
  const edgeLine =
    edge === null
      ? null
      : t(edge.by === STEP.NEXT ? "athkar.session.lastThikr" : "athkar.focus.firstThikr");
  // A new place says where it is; a count by hand says the count.
  const arrival =
    count === 0 || locked ? placeLine : t("a11y.join", { first: placeLine, second: counted });
  const [said, setSaid] = useState<Said>({ place, count, line: arrival });
  if (said.place !== place) setSaid({ place, count, line: arrival });
  // A count the audio makes stays unsaid; the recitation is playing.
  else if (said.count !== count) setSaid({ place, count, line: locked ? null : counted });
  const changed = useChangeOnly(said.line);

  if (!current) return null;

  const statusLine =
    edgeLine ?? (locked ? audioCounts : current.done ? t("athkar.session.thikrDone") : null);
  const change = gesture.holding
    ? signedCount("+", countText(room))
    : gesture.undoArmed
      ? signedCount("−", countText(1))
      : null;

  // The label says what the text draws: the Arabic, then a shown translation.
  const { arabic, translation } = words(current.text);
  const label = [
    arabic,
    ...(showTranslation && translation ? [translation] : []),
    counted,
    ...(locked ? [audioCounts] : []),
  ].reduce((first, second) => t("a11y.join", { first, second }));
  const actions = [
    ...(canTap ? [{ name: A11Y_ACTION.ACTIVATE }] : []),
    // One repeat left is what activating adds.
    ...(room > 1
      ? [{ name: FOCUS_ACTION.ADD_MANY, label: t("a11y.athkar.focus.addMany", { count: room }) }]
      : []),
    ...(canUndo ? [{ name: FOCUS_ACTION.UNDO, label: t("athkar.session.undo") }] : []),
    ...(session.canStep.next
      ? [{ name: FOCUS_ACTION.NEXT, label: t("a11y.athkar.focus.nextThikr") }]
      : []),
    ...(session.canStep.previous
      ? [{ name: FOCUS_ACTION.PREVIOUS, label: t("a11y.athkar.focus.previousThikr") }]
      : []),
  ];
  const act = ({ nativeEvent: { actionName } }: AccessibilityActionEvent) => {
    // An action can arrive after audio took the count and its entry went.
    // Each action plays the feel its gesture would.
    const { feel } = gesture;
    if (actionName === A11Y_ACTION.ACTIVATE) {
      if (!canTap) return;
      feel({ kind: COUNT_CHANGE.ADD, by: 1, left: target - count });
      session.add();
    } else if (actionName === FOCUS_ACTION.ADD_MANY) {
      if (room <= 0) return;
      feel({ kind: COUNT_CHANGE.ADD, by: room, left: target - count });
      session.addMany(room);
    } else if (actionName === FOCUS_ACTION.UNDO) {
      if (!canUndo) return;
      feel({ kind: COUNT_CHANGE.UNDO });
      session.undo();
    } else if (actionName === FOCUS_ACTION.NEXT || actionName === FOCUS_ACTION.PREVIOUS) {
      const next = actionName === FOCUS_ACTION.NEXT;
      if (!(next ? session.canStep.next : session.canStep.previous)) return;
      feel({ kind: COUNT_CHANGE.STEP });
      onStep(next ? STEP.NEXT : STEP.PREVIOUS);
    }
  };

  return {
    session,
    current,
    place,
    count,
    target,
    canUndo,
    gesture,
    large,
    sizes: FOCUS_SIZES[large?.tier ?? ATHKAR_TIER.PHONE],
    width,
    isRTL,
    reduceMotion,
    hinting,
    hintVisible: !moved,
    hintSides: opened?.sides ?? NO_SIDES,
    taps,
    placeVisible: placeShown || edge !== null,
    figures: ratioText(place + 1, items.length),
    countText: countText(count),
    targetText: countText(target),
    targetLine: t("athkar.focus.ofTarget", { target: countText(target) }),
    change,
    statusLine,
    tall,
    onTall: (textId, isTall) => {
      setTall((now) => (now[textId] === isTall ? now : { ...now, [textId]: isTall }));
      if (isTall && lift > 0) setCrowded((now) => ({ ...now, [crowdKey(textId)]: true }));
    },
    under: crowded[crowdKey(current.textId)] ? 0 : lift,
    onTextZone: setTextZone,
    label,
    hint: canTap ? t("athkar.focus.tapToIncrement") : undefined,
    actions,
    act,
    spoken: { change: changed, edge: edgeLine },
  };
};
