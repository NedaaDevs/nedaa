import {
  createContext,
  Fragment,
  forwardRef,
  memo,
  use,
  useCallback,
  useEffect,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ComponentType,
  type PropsWithChildren,
  type ReactElement,
} from "react";
import {
  FlatList,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
  type AccessibilityRole,
  type ScrollViewProps,
  type ViewProps,
  type ViewStyle,
} from "react-native";
import { screen } from "@testing-library/react-native";

import { SHEET_CHROME_PART } from "@/constants/SheetChrome";

/** Test ids for the parts gorhom draws around a sheet's content. */
export const BOTTOM_SHEET_PART = {
  CONTENT: "bottom-sheet-content",
  BACKGROUND: "bottom-sheet-background",
  HANDLE: "bottom-sheet-handle",
  HANDLE_BAR: "bottom-sheet-handle-bar",
  BACKDROP: "bottom-sheet-backdrop",
} as const;

/** gorhom's defaults for an unset prop, as a device shows them. */
const DEFAULT_SHEET_A11Y = {
  accessible: true,
  accessibilityLabel: "Bottom Sheet",
  accessibilityRole: "adjustable",
} as const;
const DEFAULT_HANDLE_A11Y = {
  accessible: true,
  accessibilityLabel: "Bottom sheet handle",
  accessibilityRole: "adjustable",
  accessibilityHint: "Drag up or down to extend or minimize the bottom sheet",
} as const;
const DEFAULT_BACKDROP_A11Y = {
  accessible: true,
  accessibilityLabel: "Bottom sheet backdrop",
  accessibilityRole: "button",
  accessibilityHint: "Tap to close the bottom sheet",
} as const;
const DEFAULT_PRESS_BEHAVIOR = "close";
const DEFAULT_DISAPPEARS_ON_INDEX = 0;

/** The English in every default above. */
export const GORHOM_SPEECH = /bottom sheet/i;

type PressBehavior = "none" | "close" | "collapse" | number;

/** gorhom's nullable props: null drops the default, undefined keeps it. */
const orDefault = <T,>(value: T | null | undefined, fallback: T) =>
  value === undefined ? fallback : (value ?? undefined);

/** An empty backdrop hint makes gorhom speak an English one. */
const backdropHint = (hint: string | null | undefined, pressBehavior: PressBehavior) =>
  orDefault(hint, DEFAULT_BACKDROP_A11Y.accessibilityHint) ||
  `Tap to ${typeof pressBehavior === "string" ? pressBehavior : "move"} the Bottom Sheet`;

type NullableA11y = {
  accessible?: boolean | null;
  accessibilityLabel?: string | null;
  accessibilityHint?: string | null;
  accessibilityRole?: AccessibilityRole | null;
};

type BackdropProps = NullableA11y &
  Pick<ViewProps, "style"> & {
    animatedIndex?: { value: number };
    disappearsOnIndex?: number;
    opacity?: number;
    pressBehavior?: PressBehavior;
  };
type BackgroundProps = Pick<ViewProps, "pointerEvents" | "style">;
type HandleProps = NullableA11y & { indicatorStyle?: ViewProps["style"] };

type ModalProps = PropsWithChildren<
  NullableA11y & {
    onChange?: (index: number) => void;
    onAnimate?: (
      fromIndex: number,
      toIndex: number,
      fromPosition: number,
      toPosition: number
    ) => void;
    onDismiss?: () => void;
    animatedIndex?: { set: (index: number) => void };
    overrideReduceMotion?: string;
    snapPoints?: (number | string)[];
    topInset?: number;
    bottomInset?: number;
    enablePanDownToClose?: boolean;
    detached?: boolean;
    style?: ViewProps["style"];
    animatedPosition?: { get: () => number; set: (position: number) => void };
    animationConfigs?: { duration?: number; easing?: unknown; stiffness?: number };
    backgroundStyle?: ViewStyle;
    backgroundComponent?: ComponentType<BackgroundProps> | null;
    handleIndicatorStyle?: ViewStyle;
    handleComponent?: ComponentType<HandleProps> | null;
    enableHandlePanningGesture?: boolean;
    enableContentPanningGesture?: boolean;
    backdropComponent?: ComponentType<BackdropProps>;
    containerComponent?: ComponentType<PropsWithChildren>;
    footerComponent?: ComponentType<{ animatedFooterPosition: { value: number } }>;
    gestureEventsHandlersHook?: () => GestureHandlers;
    keyboardBlurBehavior?: string;
  }
>;

type GestureHandler = (source: number, payload: object) => void;
type GestureHandlers = Record<
  "handleOnStart" | "handleOnChange" | "handleOnEnd" | "handleOnFinalize",
  GestureHandler
>;

/** gorhom's status enums, with its values. */
export const ANIMATION_STATUS = {
  UNDETERMINED: 0,
  RUNNING: 1,
  STOPPED: 2,
  INTERRUPTED: 3,
} as const;
export const KEYBOARD_STATUS = { UNDETERMINED: 0, SHOWN: 1, HIDDEN: 2 } as const;
export const KEYBOARD_BLUR_BEHAVIOR = { none: "none", restore: "restore" } as const;

/** The newest sheet's gorhom state, as a test drives it; fresh on mount. */
type SheetState = {
  highest: number | undefined;
  closed: number;
  keyboard: { shown: boolean; height: number };
  temporary: boolean;
  held: boolean;
  panTarget: number | null;
};
const FRESH_SHEET: SheetState = {
  /** Detents in gorhom's frame; none known until placed. */
  highest: undefined,
  closed: Number.MAX_SAFE_INTEGER,
  /** The keyboard as the system reports it: shown, and how tall. */
  keyboard: { shown: false, height: 0 },
  /** Set while gorhom holds the sheet where a keyboard put it. */
  temporary: false,
  /** Set while a hand is on the sheet. */
  held: false,
  /** The position a released pan heads for; null while none runs. */
  panTarget: null,
};
let sheet = { ...FRESH_SHEET };

/** Each mounted sheet's redraw, top last, so its hooks see `sheet`. */
const redraws: (() => void)[] = [];
const change = (next: Partial<typeof FRESH_SHEET>) => {
  sheet = { ...sheet, ...next };
  redraws.at(-1)?.();
};

/** Places the newest sheet's detents, in gorhom's frame. */
export const placeDetents = (placed: { highest: number; closed: number }) => change(placed);
/** The newest sheet's gesture handlers. */
let gestures: GestureHandlers | null = null;

const noop: GestureHandler = () => undefined;

/** gorhom's handlers; the pan itself is the test's `panSheet`. */
export const useGestureEventsHandlersDefault = (): GestureHandlers => ({
  handleOnStart: noop,
  handleOnChange: noop,
  handleOnEnd: noop,
  handleOnFinalize: noop,
});

/** A hand on the newest sheet: it takes hold, then lets go toward a detent. */
// `atOnce` lands in the release, as under Reduce Motion.
export const panSheet = {
  start: () => {
    change({ panTarget: null, held: true });
    gestures?.handleOnStart(0, {});
  },
  // `up` ends at or above the start, where gorhom keeps a temporary spot.
  end: (closes: boolean, { atOnce = false, up = false } = {}) => {
    const target = closes ? sheet.closed : (sheet.highest ?? 0);
    const props = modalProps.mock.lastCall?.[0];
    if (atOnce) props?.animatedPosition?.set(target + (props.topInset ?? 0));
    // gorhom leaves a sheet it keeps at a temporary spot where it stands.
    const temporary = up && sheet.temporary;
    const panTarget = atOnce || temporary ? null : target;
    change({ panTarget, held: false, temporary });
    gestures?.handleOnEnd(0, {});
  },
};

/** Calls the sheet's gesture hook, as gorhom's pan handlers do. */
const Gestures = ({ hook }: { hook: () => GestureHandlers }) => {
  const handlers = hook();
  useEffect(() => {
    gestures = handlers;
  });
  return null;
};

/** The system shows a keyboard this tall, 0 hiding it; a test moves it. */
// gorhom keeps a hidden keyboard's height, and moves no sheet under a hand.
export const showKeyboard = (height: number, { shown = height > 0 } = {}) =>
  change({
    keyboard: { shown, height: shown ? height : sheet.keyboard.height },
    temporary: sheet.held ? sheet.temporary : shown,
  });

/** The curve the system reports for the keyboard, as iOS sends it. */
const KEYBOARD_MOTION = { easing: "keyboard", duration: 250 } as const;

type ModalMethods = { present: () => void; dismiss: (animationConfigs?: object) => void };

/** Present inside a mounted sheet, as gorhom's internal context is. */
const SheetContext = createContext<object | null>(null);

/** Every render's props, newest last. */
export const modalProps = jest.fn<void, [ModalProps]>();

/** Puts the newest sheet at an index, as a drag or a spring moves it. */
export const moveSheet = (index: number) => modalProps.mock.lastCall?.[0].animatedIndex?.set(index);

/** gorhom's report of a move between two indexes, at the container's top. */
export const animateSheet = (from: number, to: number) =>
  modalProps.mock.lastCall?.[0].onAnimate?.(from, to, 0, 0);

/** The animation each programmatic dismiss asked for, newest last. */
export const dismissConfigs = jest.fn<void, [object | undefined]>();

/** Each presented sheet's close action, top last, as gorhom queues them. */
const presented: (() => void)[] = [];
const closeTop = () => presented.at(-1)?.();

/** While set, a presented sheet stays below its detent until `settleSheet`, as a rising one does. */
let rising = false;
export const holdSheetsRising = (held: boolean) => {
  rising = held;
};

/** While set, a dismissed sheet stays mounted, as one sliding out is. */
let leaving = false;
/** The held dismissal's end: unmount, then the onDismiss gorhom captured. */
let heldLeave: (() => void) | null = null;
export const holdSheetsLeaving = (held: boolean) => {
  leaving = held;
  heldLeave = null;
};
/** Ends the held dismissal, as gorhom does once the sheet is off screen. */
export const finishLeaving = () => {
  const end = heldLeave;
  heldLeave = null;
  end?.();
};

/** Rests the newest sheet on its first detent. */
export const settleSheet = () => modalProps.mock.lastCall?.[0].onChange?.(0);

/** gorhom's animated index once a sheet rests on its first detent. */
const SETTLED_INDEX = { value: 0 };

/** gorhom's default background: a "Bottom Sheet" stop no prop turns off. */
const DefaultBackground = ({ pointerEvents, style }: BackgroundProps) => (
  <View
    testID={BOTTOM_SHEET_PART.BACKGROUND}
    pointerEvents={pointerEvents}
    style={style}
    {...DEFAULT_SHEET_A11Y}
  />
);

/** gorhom's default handle: a stop of its own unless its props are null. */
export const BottomSheetHandle = ({ indicatorStyle, ...a11y }: HandleProps) => (
  <View
    testID={BOTTOM_SHEET_PART.HANDLE}
    accessible={orDefault(a11y.accessible, DEFAULT_HANDLE_A11Y.accessible)}
    accessibilityLabel={orDefault(a11y.accessibilityLabel, DEFAULT_HANDLE_A11Y.accessibilityLabel)}
    accessibilityRole={orDefault(a11y.accessibilityRole, DEFAULT_HANDLE_A11Y.accessibilityRole)}
    accessibilityHint={orDefault(a11y.accessibilityHint, DEFAULT_HANDLE_A11Y.accessibilityHint)}>
    <View testID={BOTTOM_SHEET_PART.HANDLE_BAR} style={indicatorStyle} />
  </View>
);

/** A part gorhom's portal stops redrawing while a dismiss runs. */
const PortalPart = memo(
  ({ draw }: { draw: () => ReactElement; frozen: boolean }) => draw(),
  (_was, next) => next.frozen
);
PortalPart.displayName = "PortalPart";

/** Where a provider's host draws a sheet's tree; null draws none. */
type PortalHost = { place: (key: string, tree: ReactElement | null) => void };
const PortalHostContext = createContext<PortalHost | null>(null);

/**
 * gorhom's provider. Its host draws each sheet's tree after the app, out of
 * every context above the sheet, as gorhom's portal does. Without one, a
 * sheet draws where it is mounted.
 */
export const BottomSheetModalProvider = ({ children }: PropsWithChildren) => {
  const [trees, setTrees] = useState<ReadonlyMap<string, ReactElement>>(() => new Map());
  const host = useMemo<PortalHost>(
    () => ({
      place: (key, tree) =>
        setTrees((was) => {
          const next = new Map(was);
          if (tree) next.set(key, tree);
          else next.delete(key);
          return next;
        }),
    }),
    []
  );
  return (
    <PortalHostContext value={host}>
      {children}
      {[...trees].map(([key, tree]) => (
        <Fragment key={key}>{tree}</Fragment>
      ))}
    </PortalHostContext>
  );
};

/** gorhom's modal without reanimated: present mounts, dismiss unmounts. */
export const BottomSheetModal = forwardRef<ModalMethods, ModalProps>((props, ref) => {
  modalProps(props);
  const host = use(PortalHostContext);
  const key = useId();
  const [mounted, setMounted] = useState(false);
  const [version, redraw] = useState(0);
  const latest = useRef(props);
  useEffect(() => {
    latest.current = props;
  });

  // A sheet mounts afresh: none of the last one's state carries over.
  const close = useCallback(() => {
    sheet = { ...FRESH_SHEET };
    setMounted(false);
    latest.current.onDismiss?.();
  }, []);

  // gorhom ignores a present while its forced close runs, and its portal
  // drops the backdrop's redraws until the close ends.
  const closingNow = useRef(false);
  const [dismissing, setDismissing] = useState(false);
  useImperativeHandle(
    ref,
    () => ({
      present: () => {
        if (!closingNow.current) setMounted(true);
      },
      dismiss: (animationConfigs?: object) => {
        dismissConfigs(animationConfigs);
        if (!leaving) return close();
        // gorhom reports the end to the onDismiss it held when the close began.
        const report = latest.current.onDismiss;
        closingNow.current = true;
        setDismissing(true);
        heldLeave = () => {
          closingNow.current = false;
          setDismissing(false);
          sheet = { ...FRESH_SHEET };
          setMounted(false);
          report?.();
        };
      },
    }),
    [close]
  );

  // Settles at the first detent once up, and queues while it is.
  useEffect(() => {
    if (!mounted) return;
    presented.push(close);
    const bump = () => redraw((n) => n + 1);
    redraws.push(bump);
    sheet = { ...FRESH_SHEET };
    if (!rising) latest.current.onChange?.(0);
    return () => {
      presented.splice(presented.indexOf(close), 1);
      redraws.splice(redraws.indexOf(bump), 1);
    };
  }, [mounted, close]);

  // gorhom's internal state, as far as a sheet's own hooks read it; a new
  // value on each change, as gorhom's shared values wake their readers.
  const internal = useMemo(
    () => ({
      version,
      animatedAnimationState: {
        get: () => {
          if (sheet.panTarget !== null)
            return { status: ANIMATION_STATUS.RUNNING, nextPosition: sheet.panTarget };
          return { status: ANIMATION_STATUS.STOPPED };
        },
      },
      animatedDetentsState: {
        get: () => ({
          highestDetentPosition: sheet.highest,
          closedDetentPosition: sheet.closed,
        }),
      },
      // gorhom's own position: the one it provides, less the top inset.
      animatedPosition: {
        get: () => (latest.current.animatedPosition?.get() ?? 0) - (latest.current.topInset ?? 0),
      },
      animatedKeyboardState: {
        get: () => ({
          status: sheet.keyboard.shown ? KEYBOARD_STATUS.SHOWN : KEYBOARD_STATUS.HIDDEN,
          height: sheet.keyboard.height,
          ...KEYBOARD_MOTION,
        }),
      },
      isInTemporaryPosition: { get: () => sheet.temporary },
    }),
    [version]
  );

  const tree = mounted ? (
    <SheetParts sheet={props} internal={internal} dismissing={dismissing} />
  ) : null;
  // gorhom's portal hands the host the sheet's tree on each render.
  useLayoutEffect(() => host?.place(key, tree));
  useLayoutEffect(() => () => host?.place(key, null), [host, key]);
  return host ? null : tree;
});
BottomSheetModal.displayName = "BottomSheetModal";

type SheetPartsProps = { sheet: ModalProps; internal: object; dismissing: boolean };

/** The sheet's parts in gorhom's order: backdrop, background, content, footer, handle. */
const SheetParts = ({ sheet: props, internal, dismissing }: SheetPartsProps) => {
  const Container = props.containerComponent ?? Fragment;
  const Backdrop = props.backdropComponent;
  // An unset part draws gorhom's default; null draws none.
  const Background =
    props.backgroundComponent === undefined ? DefaultBackground : props.backgroundComponent;
  const Handle = props.handleComponent === undefined ? BottomSheetHandle : props.handleComponent;
  const Footer = props.footerComponent;
  return (
    <Container>
      {Backdrop ? (
        <PortalPart
          frozen={dismissing}
          draw={() => <Backdrop animatedIndex={SETTLED_INDEX} style={StyleSheet.absoluteFill} />}
        />
      ) : null}
      {Background ? (
        <Background pointerEvents="none" style={[StyleSheet.absoluteFill, props.backgroundStyle]} />
      ) : null}
      <View
        testID={BOTTOM_SHEET_PART.CONTENT}
        accessible={orDefault(props.accessible, DEFAULT_SHEET_A11Y.accessible)}
        accessibilityLabel={orDefault(
          props.accessibilityLabel,
          DEFAULT_SHEET_A11Y.accessibilityLabel
        )}
        accessibilityRole={orDefault(
          props.accessibilityRole,
          DEFAULT_SHEET_A11Y.accessibilityRole
        )}>
        <SheetContext value={internal}>
          {props.gestureEventsHandlersHook ? (
            <Gestures hook={props.gestureEventsHandlersHook} />
          ) : null}
          {props.children}
        </SheetContext>
      </View>
      {Footer ? (
        <SheetContext value={internal}>
          <Footer animatedFooterPosition={SETTLED_INDEX} />
        </SheetContext>
      ) : null}
      {/* gorhom lays the handle out after the content, so it draws on top. */}
      {Handle ? <Handle indicatorStyle={props.handleIndicatorStyle} /> : null}
    </Container>
  );
};

/** gorhom's backdrop, touchable only above the index it disappears on. */
export const BottomSheetBackdrop = ({
  animatedIndex,
  disappearsOnIndex = DEFAULT_DISAPPEARS_ON_INDEX,
  accessible,
  accessibilityLabel,
  accessibilityHint,
  accessibilityRole,
  pressBehavior = DEFAULT_PRESS_BEHAVIOR,
  style,
  opacity,
}: BackdropProps) => {
  // gorhom's own backdrop throws on its first render without animatedIndex.
  if (!animatedIndex) throw new TypeError("BottomSheetBackdrop rendered without animatedIndex");
  return (
    <Pressable
      testID={BOTTOM_SHEET_PART.BACKDROP}
      pointerEvents={animatedIndex.value > disappearsOnIndex ? "auto" : "none"}
      style={[style, { opacity }]}
      // "none" ignores a tap; "collapse" or an index snaps the sheet instead.
      onPress={pressBehavior === "close" ? closeTop : undefined}
      accessible={orDefault(accessible, DEFAULT_BACKDROP_A11Y.accessible)}
      accessibilityLabel={orDefault(accessibilityLabel, DEFAULT_BACKDROP_A11Y.accessibilityLabel)}
      accessibilityHint={backdropHint(accessibilityHint, pressBehavior)}
      accessibilityRole={orDefault(accessibilityRole, DEFAULT_BACKDROP_A11Y.accessibilityRole)}
    />
  );
};

/** gorhom's parts, and the app's sheet background, that a reader must skip. */
const SILENT_PARTS = [
  BOTTOM_SHEET_PART.CONTENT,
  BOTTOM_SHEET_PART.BACKGROUND,
  BOTTOM_SHEET_PART.HANDLE,
  SHEET_CHROME_PART.BACKGROUND,
];

const isStop = ({ props }: ReturnType<typeof screen.getByTestId>) =>
  Boolean(
    props.accessible ||
    props.accessibilityLabel ||
    props.accessibilityHint ||
    props.accessibilityRole
  );

/** The native id the mock's sheet scroll view carries. */
const SHEET_SCROLLER_ID = "bottom-sheet-scroll-view";

/** The sheet scroll view that holds a node, or null when none does. */
export const sheetScrollerOf = (node: ReturnType<typeof screen.getByRole>) => {
  let host = node.parent;
  while (host && host.props.nativeID !== SHEET_SCROLLER_ID) host = host.parent;
  return host;
};

/** gorhom's stops: its English, or one of SILENT_PARTS a reader lands on. */
export const gorhomStops = () => {
  const all = { includeHiddenElements: true };
  const stops = new Set([
    ...screen.queryAllByLabelText(GORHOM_SPEECH, all),
    ...screen.queryAllByHintText(GORHOM_SPEECH, all),
    ...SILENT_PARTS.flatMap((part) => screen.queryAllByTestId(part, all)).filter(isStop),
  ]);
  return [...stops].map(({ props }) => ({
    testID: props.testID,
    label: props.accessibilityLabel,
    hint: props.accessibilityHint,
    role: props.accessibilityRole,
  }));
};

export const BottomSheetView = View;
/** gorhom's footer, drawn after the content without its pinning. */
export const BottomSheetFooter = ({ children }: PropsWithChildren) => <View>{children}</View>;
/** Marked, so a test can tell it from a plain ScrollView. */
export const BottomSheetScrollView = (props: ScrollViewProps) => (
  <ScrollView nativeID={SHEET_SCROLLER_ID} {...props} />
);
export const BottomSheetFlatList = FlatList;
export const BottomSheetTextInput = TextInput;

/** Null outside a sheet when `unsafe`, as gorhom's hook returns. */
export const useBottomSheetInternal = (unsafe?: boolean) => {
  const context = use(SheetContext);
  if (!unsafe && context === null) throw new Error("useBottomSheetInternal outside a sheet");
  return context;
};

/** gorhom builds its timing config from these; the mock hands them back. */
export const useBottomSheetTimingConfigs = <T,>(configs: T) => configs;

export const useBottomSheetModal = () => ({ dismiss: closeTop });
