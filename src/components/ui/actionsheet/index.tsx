import React, {
  createContext,
  createRef,
  use,
  useCallback,
  useEffect,
  useEffectEvent,
  useMemo,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type PropsWithChildren,
  type ReactNode,
  type RefObject,
} from "react";
import { getTokenValue, styled, Theme, useThemeName, View, Text as TamaguiText } from "tamagui";
import { useTranslation } from "react-i18next";
import { BrightnessTheme } from "@/components/ui/brightness-theme";
import { useTheme, useThemeColor } from "@/components/ui/theme-color";
import { useTextScale } from "@/hooks/useTextScale";
import type { GetProps, ThemeName } from "tamagui";
import {
  BackHandler,
  FlatList,
  Platform,
  Pressable as RNPressable,
  StyleSheet,
  useWindowDimensions,
  View as RNView,
  type StyleProp,
  type ViewStyle,
  type HostInstance,
  type ViewInstance,
} from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  ReduceMotion,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";
import { SafeAreaInsetsContext, useSafeAreaInsets } from "react-native-safe-area-context";
import { scheduleOnRN } from "react-native-worklets";
import {
  BottomSheetFooter,
  BottomSheetModal,
  BottomSheetScrollView,
  KEYBOARD_BLUR_BEHAVIOR,
  useBottomSheetModal,
  type BottomSheetBackdropProps,
  type BottomSheetBackgroundProps,
  type BottomSheetFooterProps,
  type BottomSheetScrollViewMethods,
} from "@gorhom/bottom-sheet";
import { BlurTargetView } from "expo-blur";
import { X } from "lucide-react-native";
import {
  SheetLayerContext,
  useAppCovered,
  useCoverApp,
  useSheetLayer,
} from "@/components/ui/actionsheet/cover";
import { useRTL } from "@/contexts/RTLContext";
import {
  createSheetGestures,
  keyboardMotion,
  KeyboardWatch,
  type KeyboardCurve,
} from "@/components/ui/actionsheet/internal";
import {
  dialogLift,
  dialogMargins,
  fitsHalf,
  halfMargins,
  halfRooms,
  SHEET_PRESENTATION,
  sheetMargins,
  sheetPresentation,
  type DialogHalf,
  type SheetPresentation,
} from "@/components/ui/actionsheet/presentation";
import { useFoldedSheet } from "@/components/ui/actionsheet/useFoldedSheet";
import {
  SheetBackground,
  UNGROUPED_CONTENT,
  useDialogBottomInset,
  useSheetTopInset,
} from "@/components/ui/sheet-chrome";
import { Icon } from "@/components/ui/icon";
import { Material, MATERIAL } from "@/components/ui/material";
import { useElevationShadow } from "@/components/ui/material/edge";
import { FOCUS_RING, Pressable, type PressableProps } from "@/components/ui/pressable";
import { ELEVATION_LEVEL } from "@/constants/Elevation";
import { HAPTIC_FEEDBACK } from "@/constants/Haptics";
import { PlatformType } from "@/enums/app";
import { SHEET_CURVE, SHEET_MOTION, SPRING } from "@/constants/Motion";
import { useHaptic } from "@/hooks/useHaptic";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { focusOn, restoreFocusOn } from "@/utils/accessibilityFocus";

/** No size token sits at 5. */
const GRABBER_HEIGHT = 5;

/** The header's height: grabber plus the space above and below it. */
const headerHeight = () =>
  getTokenValue("$2", "space") + GRABBER_HEIGHT + getTokenValue("$3.5", "space");

/** Leaving: a timing on the iOS sheet curve. */
const LEAVE = { duration: SHEET_MOTION.DISMISS_MS, easing: Easing.bezier(...SHEET_CURVE) };

/** A dialog's footer, clipped to the dialog's rounded foot. */
const dialogFoot = (): ViewStyle => ({
  overflow: "hidden",
  borderBottomLeftRadius: getTokenValue("$sheet", "radius"),
  borderBottomRightRadius: getTokenValue("$sheet", "radius"),
});

const REDUCED_FADE = { duration: SHEET_MOTION.REDUCED_FADE_MS };

const SCRIM_FADE = { duration: SHEET_MOTION.SCRIM_MS };

const HERO_FADE = { duration: SHEET_MOTION.HERO_FADE_MS };

// After a window change, TalkBack can pick a default stop as the app is uncovered.
const ANDROID_READER_FOCUS_SETTLE_MS = 600;

/** gorhom's index for a sheet that is closed or closing. */
export const CLOSED_INDEX = -1;

const AnimatedPressable = Animated.createAnimatedComponent(RNPressable);

/** Test ids for the parts a test reaches. */
export const ACTIONSHEET_PART = {
  LAYER: "actionsheet-layer",
  CLOSE: "actionsheet-close",
  HEADER: "actionsheet-header",
  GRABBER: "actionsheet-grabber",
  BODY: "actionsheet-body",
  FRAME: "actionsheet-frame",
  SCRIM: "actionsheet-scrim",
  HERO: "actionsheet-hero",
  FOOTER: "actionsheet-footer",
} as const;

/** Drawn in the top sheet's layer, where iOS lets a reader reach it. */
const ActionsheetOverlay = createContext<ReactNode>(null);

/**
 * Where ActionsheetTitle registers its view for the sheet to focus. A host that
 * draws a sheet's body in place, outside a sheet, provides its own.
 */
const TitleContext = createContext<RefObject<ViewInstance | null> | null>(null);

const NO_TITLE = createRef<ViewInstance>();

/** The sheet's title, for content that sends reader focus back to it. */
const useActionsheetTitle = (): RefObject<ViewInstance | null> => use(TitleContext) ?? NO_TITLE;

/** Whether the sheet stays up; false from the start of any close. */
const OpenContext = createContext(false);

/** For content that speaks: whether its sheet stays up; false outside one. */
const useActionsheetOpen = () => use(OpenContext);

/** Whether the sheet has reached a detent; false while it first rises. */
const SettledContext = createContext(false);

type BlurTarget = RefObject<ViewInstance | null>;

/** The content view whose pixels the header blurs on Android. */
const BlurTargetContext = createContext<BlurTarget | null>(null);

/**
 * gorhom's handle, drawn as the blurred header with the grabber. Its negative
 * margin gives it no room of its own, so it lies over the content's top.
 */
const SheetHeader = ({ blurTarget }: { blurTarget: BlurTarget }) => (
  <Material
    testID={ACTIONSHEET_PART.HEADER}
    material={MATERIAL.SHEET_HEADER}
    radius="$sheet"
    blurTarget={blurTarget}
    height={headerHeight()}
    marginBottom={-headerHeight()}
    alignItems="center"
    paddingTop="$2"
    paddingBottom="$3.5"
    accessibilityElementsHidden
    importantForAccessibility="no-hide-descendants">
    <View
      testID={ACTIONSHEET_PART.GRABBER}
      width="$9"
      height={GRABBER_HEIGHT}
      borderRadius="$pill"
      backgroundColor="$handle"
    />
  </Material>
);

type SheetScrimProps = {
  shown: SharedValue<number>;
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
  hasCloseButton: boolean;
  // gorhom's portal drops a dismissing sheet's redraws, so the scrim reads
  // the close from a slot it watches itself.
  closingSlot: Slot<boolean>;
  letsTouchesThroughWhileClosing: boolean;
};

/** The dimmed screen behind a sheet; a tap on it closes the sheet. */
const SheetScrim = ({
  shown,
  onPress,
  style,
  hasCloseButton,
  closingSlot,
  letsTouchesThroughWhileClosing,
}: SheetScrimProps) => {
  const { t } = useTranslation();
  const closing = useSlot(closingSlot);
  const scrim = useThemeColor("$scrim");
  const faded = useAnimatedStyle(() => ({ opacity: shown.get() }));
  // A closing scrim leaves the reader's path.
  const hideFromReader = closing || (Platform.OS === PlatformType.IOS && hasCloseButton);
  return (
    <AnimatedPressable
      testID={ACTIONSHEET_PART.SCRIM}
      style={[style, { backgroundColor: scrim }, faded]}
      pointerEvents={closing && letsTouchesThroughWhileClosing ? "none" : "auto"}
      onPress={onPress}
      accessible={!hideFromReader}
      accessibilityElementsHidden={hideFromReader}
      importantForAccessibility={hideFromReader ? "no-hide-descendants" : undefined}
      accessibilityRole="button"
      accessibilityLabel={t("a11y.dismiss")}
    />
  );
};

type ModalLayerProps = PropsWithChildren<{
  fade: SharedValue<number>;
  /** The theme where the sheet is mounted; unset keeps the app's. */
  themeName?: Slot<ThemeName>;
}>;

// The app's sibling holding backdrop and sheet: VoiceOver stays inside it,
// and the escape gesture closes the top sheet.
// gorhom draws it at the app's root, out of any theme above the sheet, so it
// lays the theme where the sheet is mounted on every part again. The toast
// keeps the app's theme.
const ModalLayer = ({ fade, themeName, children }: ModalLayerProps) => {
  const { dismiss } = useBottomSheetModal();
  const { id, top } = useSheetLayer();
  const overlay = use(ActionsheetOverlay);
  const faded = useAnimatedStyle(() => ({ opacity: fade.get() }));
  return (
    <Animated.View
      testID={ACTIONSHEET_PART.LAYER}
      style={[StyleSheet.absoluteFill, faded]}
      pointerEvents="box-none"
      accessibilityViewIsModal
      onAccessibilityEscape={() => dismiss()}>
      {themeName ? (
        <MountTheme slot={themeName}>
          <SheetLayerContext value={id}>{children}</SheetLayerContext>
        </MountTheme>
      ) : (
        <SheetLayerContext value={id}>{children}</SheetLayerContext>
      )}
      {top ? overlay : null}
    </Animated.View>
  );
};

// --- Actionsheet ---
// Built on @gorhom/bottom-sheet so an inner ActionsheetScrollView scrolls instead of
// dragging the whole sheet. `isOpen` is bridged to present/dismiss; gorhom supplies
// the backdrop and handle, so ActionsheetBackdrop/DragIndicator render nothing.

type ActionsheetProps = {
  isOpen?: boolean;
  /** Once per close the person makes; never when the screen sets isOpen false. */
  onClose?: () => void;
  /** Each detent as a percentage of the screen's height. */
  snapPoints?: number[];
  /** The half a dialog that fits it stands in, at its tallest detent. */
  dialogHalf?: DialogHalf;
  /** The half beside an upright fold; under a level one it stands below. */
  foldHalf?: DialogHalf;
  /** Sizes the sheet to its content instead of a detent. */
  fitContent?: boolean;
  /** Gets screen-reader focus back once the sheet closes: its opener. */
  finalFocusRef?: RefObject<HostInstance | null>;
  /** Gets screen-reader focus once the sheet is up; the title when unset or empty. */
  initialFocusRef?: RefObject<HostInstance | null>;
  /** The visible close button supplies VoiceOver's dismiss stop. */
  hasCloseButton?: boolean;
  /** Pinned to the sheet's bottom edge while the content scrolls behind it. */
  footer?: ReactNode;
  /** A drag moves and closes the sheet; off while the content owns the drag. */
  draggable?: boolean;
  /** Draws the whole sheet light or dark, whatever the app's theme. */
  dark?: boolean;
  /** Lets touches through while the sheet closes; off, the scrim takes them.
   *  The reader needs it so a quick tap on the page counts as its sheet
   *  goes. */
  letsTouchesThroughWhileClosing?: boolean;
  children?: React.ReactNode;
};

/** Holds a value gorhom's portal may drop: a change redraws its readers. */
type Slot<T> = {
  get: () => T;
  set: (next: T) => void;
  subscribe: (listener: () => void) => () => void;
};

const createSlot = <T,>(initial: T): Slot<T> => {
  let content = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => content,
    set: (next) => {
      content = next;
      listeners.forEach((listener) => listener());
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
};

const useSlot = <T,>(slot: Slot<T>) => useSyncExternalStore(slot.subscribe, slot.get);

/** Draws its subtree in the theme a slot names, redrawn when it changes. */
const MountTheme = ({ slot, children }: PropsWithChildren<{ slot: Slot<ThemeName> }>) => (
  <Theme name={useSlot(slot)}>{children}</Theme>
);

/** A dialog's footer: a rounded foot, clear of the home indicator. */
// gorhom portals the footer, so it reads the presentation from a slot.
const FooterFrame = ({ content, dialog }: { content: Slot<ReactNode>; dialog: Slot<boolean> }) => {
  const insets = useSafeAreaInsets();
  const inDialog = useSlot(dialog);
  return (
    <RNView testID={ACTIONSHEET_PART.FOOTER} style={inDialog ? dialogFoot() : undefined}>
      <SafeAreaInsetsContext value={inDialog ? { ...insets, bottom: 0 } : insets}>
        {useSlot(content)}
      </SafeAreaInsetsContext>
    </RNView>
  );
};

const SheetModal: React.FC<ActionsheetProps> = ({
  isOpen = false,
  onClose,
  snapPoints = [50],
  dialogHalf,
  foldHalf,
  fitContent = false,
  finalFocusRef,
  initialFocusRef,
  hasCloseButton = false,
  footer,
  draggable = true,
  letsTouchesThroughWhileClosing = false,
  children,
}) => {
  const theme = useTheme();
  // The theme where the sheet is mounted: a set brightness, a page's scheme
  // or the app's. Held in a slot, so a change redraws an open sheet in place.
  const themeName = useThemeName();
  const [themeSlot] = useState(() => createSlot(themeName));
  useLayoutEffect(() => themeSlot.set(themeName), [themeSlot, themeName]);
  const reduced = useReducedMotion();
  const snapHaptic = useHaptic(HAPTIC_FEEDBACK.LIGHT);
  const shadow = useElevationShadow(ELEVATION_LEVEL.E3);
  // The whole layer's opacity; it moves only under Reduce Motion.
  const fade = useSharedValue(1);
  const scrim = useSharedValue(0);
  // The sheet's index as it moves, fractional between detents.
  const animatedIndex = useSharedValue(CLOSED_INDEX);
  // The detent a running close left; null while none runs.
  const leftFrom = useSharedValue<number | null>(null);
  // gorhom's position, and the dialog's lift above it.
  const position = useSharedValue(0);
  const lift = useSharedValue(0);
  // The share of the lift drawn: none while closing or on the keyboard.
  const factor = useSharedValue(0);
  // Whether gorhom stands the dialog on the keyboard.
  const keyboardUp = useSharedValue(false);
  // A close or a hand owns the factor until it ends.
  const leavingNow = useSharedValue(false);
  const holding = useSharedValue(false);
  const topInset = useSheetTopInset();
  const bottomGap = useDialogBottomInset();
  const ref = useRef<BottomSheetModal>(null);
  const title = useRef<ViewInstance>(null);
  const blurTarget = useRef<ViewInstance>(null);
  const hasPresented = useRef(false);
  // gorhom ignores a present until a dismiss it runs reports.
  const dismissing = useRef(false);
  // Set when the screen closed the sheet; gorhom's report is then not news.
  const byScreen = useRef(false);
  // Read when gorhom reports, which may be an old render's handler.
  const openNow = useRef(isOpen);
  const onCloseNow = useRef(onClose);
  useLayoutEffect(() => {
    openNow.current = isOpen;
    onCloseNow.current = onClose;
  });
  // Bumped to present again a reopen that waited out the last close.
  const [reopens, setReopens] = useState(0);
  const leaving = useRef(false);
  // Set once the sheet first settles; a later snap is the user's own move.
  const settled = useRef(false);
  // Up from its first settle until gorhom reports it dismissed.
  const [shown, setShown] = useState(false);
  // From the start of a close until the sheet is back at a detent or dismissed.
  const [closing, setClosing] = useState(false);
  useCoverApp(shown);
  const covered = useAppCovered();
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  // The sheet lays out in the app's direction, under its RTL view.
  const { isRTL } = useRTL();
  // The kind is read at open and held until dismissed: a keyboard that
  // shrinks the window must not rebuild an open sheet.
  const live = sheetPresentation({ width, height });
  const [held, setHeld] = useState<SheetPresentation | null>(null);
  if (isOpen && held === null) setHeld(live);
  const dialog = (held ?? live) === SHEET_PRESENTATION.DIALOG;
  const folded = useFoldedSheet(foldHalf);
  const rooms = halfRooms(width);
  const flatHalf =
    dialog && dialogHalf && fitsHalf(rooms, insets, dialogHalf)
      ? halfMargins(width, rooms, insets, dialogHalf, isRTL)
      : undefined;
  const inHalf = folded.margins ?? flatHalf;
  const tallest = inHalf !== undefined;
  // A dialog's frame: the window less its margins, or what a fold leaves of it.
  const frame =
    Math.min(height - (dialog ? topInset : 0), folded.maxHeight ?? height) -
    (dialog ? bottomGap : 0);
  // gorhom measures a percentage below the top inset, so it gets points of
  // the window, its container. A dialog takes only one snap point: its first,
  // or its last in a half.
  const points = useMemo(() => {
    const all = [...new Set(snapPoints.map((n) => Math.min((n * height) / 100, frame)))];
    if (!dialog) return all;
    return tallest ? all.slice(-1) : all.slice(0, 1);
  }, [snapPoints, height, frame, dialog, tallest]);
  // The sheet's height at its detent: measured when it fits its content.
  const [measured, setMeasured] = useState(0);
  const sheetHeight = fitContent ? measured : (points[0] ?? 0);
  // gorhom rests a dialog on its frame's foot; half the room above centres it.
  const centring = dialog ? Math.max(0, (frame - sheetHeight) / 2) : 0;
  const motion = reduced ? ReduceMotion.Always : ReduceMotion.Never;
  // Read on the UI thread: the worklets below are built once and follow it.
  const motionNow = useSharedValue(motion);
  useEffect(() => motionNow.set(motion), [motionNow, motion]);
  // Set outright: gorhom moves the sheet for a new size on its own timing.
  useEffect(() => lift.set(centring), [lift, centring]);
  const lifted = useAnimatedStyle(() => ({
    marginTop: -dialogLift(lift.get(), factor.get(), position.get() - topInset),
  }));
  // The factor a settled dialog rests at: none while on the keyboard.
  const resting = useCallback(() => {
    "worklet";
    return keyboardUp.get() ? 0 : 1;
  }, [keyboardUp]);
  const raise = useCallback(() => {
    leavingNow.set(false);
    factor.set(withSpring(resting(), { ...SPRING.SETTLE, reduceMotion: motion }));
  }, [factor, leavingNow, resting, motion]);
  // A close starts here as well as in onAnimate: gorhom reports none
  // before the sheet first settles.
  const fadeOut = useCallback(() => {
    "worklet";
    leavingNow.set(true);
    scrim.set(withTiming(0, SCRIM_FADE));
    factor.set(withTiming(0, { ...LEAVE, reduceMotion: motionNow.get() }));
  }, [leavingNow, scrim, factor, motionNow]);
  // A caught close back at a detent brings the scrim and the lift back.
  // A hand's release says whether gorhom keeps the sheet on a keyboard's spot.
  const comeBack = useCallback(
    (onKeyboard?: boolean) => {
      "worklet";
      leftFrom.set(null);
      leavingNow.set(false);
      scrim.set(withTiming(1, SCRIM_FADE));
      const to = onKeyboard === undefined ? resting() : Number(!onKeyboard);
      factor.set(withSpring(to, { ...SPRING.SETTLE, reduceMotion: motionNow.get() }));
      scheduleOnRN(setClosing, false);
    },
    [leftFrom, leavingNow, scrim, factor, resting, motionNow]
  );
  // The lift goes and comes back on the keyboard's own curve, as the sheet does.
  const onKeyboard = useCallback(
    (shown: boolean, curve: KeyboardCurve) => {
      "worklet";
      keyboardUp.set(shown);
      if (leavingNow.get() || holding.get()) return;
      factor.set(keyboardMotion(resting(), curve, motionNow.get()));
    },
    [keyboardUp, leavingNow, holding, factor, resting, motionNow]
  );
  // gorhom reports nothing when a caught close climbs back to the detent it left.
  // Under a hand, the release brings them back instead.
  useAnimatedReaction(
    () => animatedIndex.get(),
    (now) => {
      const from = leftFrom.get();
      if (from !== null && now >= from && !holding.get()) comeBack();
    }
  );
  // A hand holds the lift and scrim, and lets them go with the sheet.
  const gestures = useMemo(
    () =>
      createSheetGestures({
        take: () => {
          "worklet";
          holding.set(true);
          cancelAnimation(factor);
          cancelAnimation(scrim);
        },
        release: (closes, onKeyboard) => {
          "worklet";
          holding.set(false);
          if (closes) {
            fadeOut();
            scheduleOnRN(setClosing, true);
          } else comeBack(onKeyboard);
        },
      }),
    [holding, factor, scrim, fadeOut, comeBack]
  );

  // Focus moves into the sheet once it is up, and back out after.
  useEffect(() => {
    if (!shown) return;
    focusOn(initialFocusRef?.current ?? title.current);
    return () => {
      leaving.current = true;
    };
  }, [shown, initialFocusRef]);

  // The opener is reachable once the app is uncovered.
  useEffect(() => {
    if (isOpen || shown || covered || !leaving.current) return;
    const restore = () => {
      leaving.current = false;
      restoreFocusOn(finalFocusRef?.current);
    };

    if (Platform.OS === PlatformType.ANDROID && finalFocusRef?.current) {
      const timeout = setTimeout(restore, ANDROID_READER_FOCUS_SETTLE_MS);
      return () => clearTimeout(timeout);
    }

    restore();
  }, [isOpen, shown, covered, finalFocusRef]);

  // Under Reduce Motion the sheet fades in where it stands.
  const present = useEffectEvent(() => {
    if (dismissing.current) return;
    setClosing(false);
    byScreen.current = false;
    hasPresented.current = true;
    fade.set(reduced ? 0 : 1);
    if (reduced) fade.set(withTiming(1, REDUCED_FADE));
    scrim.set(0);
    scrim.set(withTiming(1, SCRIM_FADE));
    ref.current?.present();
  });

  // Under Reduce Motion the sheet fades out, then goes at once.
  const leave = useEffectEvent(() => {
    byScreen.current = true;
    setClosing(true);
    if (!reduced) {
      fadeOut();
      dismissing.current = true;
      ref.current?.dismiss(LEAVE);
      return;
    }
    fade.set(withTiming(0, REDUCED_FADE));
    const timer = setTimeout(() => {
      // A close that already reported leaves nothing to dismiss.
      if (!hasPresented.current) return;
      dismissing.current = true;
      ref.current?.dismiss();
    }, SHEET_MOTION.REDUCED_FADE_MS);
    return () => clearTimeout(timer);
  });

  // Present on open; dismiss on a programmatic close only. hasPresented guards both
  // the never-dismiss-before-present case and the reopen case: gorhom's onDismiss
  // resets it, so a gorhom-initiated close (swipe/backdrop) doesn't trigger a
  // redundant dismiss() that would wedge the next present().
  useEffect(() => {
    if (isOpen) return present();
    if (hasPresented.current) return leave();
  }, [isOpen, reopens]);

  const handleChange = useCallback(
    (index: number) => {
      if (index <= CLOSED_INDEX) return;
      if (settled.current) void snapHaptic();
      // gorhom reports no open that lands at once, as under Reduce Motion.
      else raise();
      settled.current = true;
      setShown(true);
    },
    [snapHaptic, raise]
  );

  // Every close passes here: the scrim fades and the content goes quiet.
  const handleAnimate = useCallback(
    (from: number, to: number) => {
      const closes = to === CLOSED_INDEX;
      // A caught close sent on to another detent brings the scrim back.
      const caught = !closes && leftFrom.get() !== null;
      leftFrom.set(closes ? from : null);
      setClosing(closes);
      if (closes) fadeOut();
      if (caught) scrim.set(withTiming(1, SCRIM_FADE));
      if (from === CLOSED_INDEX || caught) raise();
    },
    [leftFrom, scrim, fadeOut, raise]
  );

  // The screen hears once of each close it did not make itself.
  const handleDismiss = useCallback(() => {
    hasPresented.current = false;
    dismissing.current = false;
    settled.current = false;
    setHeld(null);
    factor.set(0);
    keyboardUp.set(false);
    leavingNow.set(false);
    leftFrom.set(null);
    setShown(false);
    setClosing(false);
    const screenClosed = byScreen.current;
    byScreen.current = false;
    if (!screenClosed) onCloseNow.current?.();
    // A reopen that came while this close ran goes up once it ends.
    else if (openNow.current) setReopens((n) => n + 1);
  }, [leftFrom, factor, keyboardUp, leavingNow]);

  const dismissOnCurve = useCallback(() => {
    setClosing(true);
    fadeOut();
    dismissing.current = true;
    ref.current?.dismiss(LEAVE);
  }, [fadeOut]);

  useEffect(() => {
    if (!isOpen) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      dismissOnCurve();
      return true;
    });
    return () => sub.remove();
  }, [isOpen, dismissOnCurve]);

  const renderHandle = useCallback(() => <SheetHeader blurTarget={blurTarget} />, []);

  const renderLayer = useCallback(
    ({ children: layer }: PropsWithChildren) => (
      <ModalLayer fade={fade} themeName={themeSlot}>
        {layer}
      </ModalLayer>
    ),
    [fade, themeSlot]
  );

  const [closingSlot] = useState(() => createSlot(false));
  useLayoutEffect(() => closingSlot.set(closing), [closingSlot, closing]);
  // The scrim colour carries its own alpha; the fade runs it from 0 to 1.
  const renderBackdrop = useCallback(
    ({ style }: BottomSheetBackdropProps) => (
      <SheetScrim
        shown={scrim}
        onPress={dismissOnCurve}
        style={style}
        hasCloseButton={hasCloseButton}
        closingSlot={closingSlot}
        letsTouchesThroughWhileClosing={letsTouchesThroughWhileClosing}
      />
    ),
    [scrim, dismissOnCurve, hasCloseButton, closingSlot, letsTouchesThroughWhileClosing]
  );

  const [footerSlot] = useState(() => createSlot(footer));
  const [dialogSlot] = useState(() => createSlot(dialog));
  useLayoutEffect(() => footerSlot.set(footer), [footerSlot, footer]);
  useLayoutEffect(() => dialogSlot.set(dialog), [dialogSlot, dialog]);
  const renderFooter = useCallback(
    (props: BottomSheetFooterProps) => (
      <BottomSheetFooter {...props}>
        <FooterFrame content={footerSlot} dialog={dialogSlot} />
      </BottomSheetFooter>
    ),
    [footerSlot, dialogSlot]
  );
  const renderBackground = useCallback(
    (props: BottomSheetBackgroundProps) => (
      <SheetBackground
        {...props}
        onLayout={({ nativeEvent }) => setMeasured(nativeEvent.layout.height)}
      />
    ),
    []
  );

  const margins = inHalf ?? (dialog ? dialogMargins : sheetMargins)(width, insets, isRTL);
  return (
    <BottomSheetModal
      ref={ref}
      snapPoints={fitContent ? undefined : points}
      enableDynamicSizing={fitContent}
      topInset={topInset}
      bottomInset={dialog ? bottomGap : undefined}
      detached={dialog}
      // A blurred keyboard returns a dialog to its detent, centred again.
      keyboardBlurBehavior={dialog ? KEYBOARD_BLUR_BEHAVIOR.restore : undefined}
      gestureEventsHandlersHook={gestures}
      style={dialog ? [margins, lifted] : margins}
      animatedPosition={position}
      enablePanDownToClose={draggable}
      enableHandlePanningGesture={draggable}
      enableContentPanningGesture={draggable}
      onChange={handleChange}
      onAnimate={handleAnimate}
      onDismiss={handleDismiss}
      animatedIndex={animatedIndex}
      animationConfigs={SPRING.SETTLE}
      overrideReduceMotion={reduced ? ReduceMotion.Always : ReduceMotion.Never}
      {...UNGROUPED_CONTENT}
      containerComponent={renderLayer}
      backdropComponent={renderBackdrop}
      footerComponent={footer ? renderFooter : undefined}
      handleComponent={renderHandle}
      backgroundComponent={renderBackground}
      backgroundStyle={{ backgroundColor: theme.raised.val, boxShadow: shadow }}>
      <TitleContext value={title}>
        <BlurTargetContext value={blurTarget}>
          <SettledContext value={shown}>
            {dialog ? <KeyboardWatch onChange={onKeyboard} /> : null}
            <SafeAreaInsetsContext value={dialog ? { ...insets, bottom: 0 } : insets}>
              <OpenContext value={isOpen && !closing}>{children}</OpenContext>
            </SafeAreaInsetsContext>
          </SettledContext>
        </BlurTargetContext>
      </TitleContext>
    </BottomSheetModal>
  );
};

/** The sheet; a set brightness also colours the surface it reads here. */
const Actionsheet: React.FC<ActionsheetProps> = (props) =>
  props.dark === undefined ? (
    <SheetModal {...props} />
  ) : (
    <BrightnessTheme dark={props.dark}>
      <SheetModal {...props} />
    </BrightnessTheme>
  );
Actionsheet.displayName = "Actionsheet";

// --- ActionsheetBackdrop ---
// gorhom renders the backdrop from the modal config, so the child is a no-op kept
// for API compatibility with existing consumers.

const ActionsheetBackdrop: React.FC = () => null;
ActionsheetBackdrop.displayName = "ActionsheetBackdrop";

// --- ActionsheetContent ---

type ActionsheetContentProps = {
  children?: React.ReactNode;
  /** Lets the content draw its own insets, for a full-bleed list or media. */
  unpadded?: boolean;
  /** How far down the content opens, in points, for a list that opens at a row of its own. */
  openAt?: number;
};

const ActionsheetContent: React.FC<ActionsheetContentProps> = ({ children, unpadded, openAt }) => {
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const settled = use(SettledContext);
  const scroller = useRef<BottomSheetScrollViewMethods>(null);
  const scrollDown = useEffectEvent((y: number) =>
    scroller.current?.scrollTo({ y, animated: !reduced })
  );
  // gorhom snaps a rising sheet's scroll view back to its top, so the move waits for the detent.
  useEffect(() => {
    if (settled && openAt !== undefined) scrollDown(openAt);
  }, [settled, openAt]);
  // Android blurs only this view's pixels under the header.
  const blurTarget = use(BlurTargetContext);
  // The last control sits a step above the home indicator, never on it.
  const paddingBottom = Math.max(
    getTokenValue("$6", "space"),
    insets.bottom + getTokenValue("$2", "space")
  );
  // The scrollable must be the modal's content directly — gorhom doesn't scroll a
  // BottomSheetScrollView nested inside a BottomSheetView. So the content IS the
  // scroll view; ActionsheetScrollView below is a passthrough.
  return (
    // A tap on a row lands while the keyboard is up, not only closing it.
    <BottomSheetScrollView ref={scroller} keyboardShouldPersistTaps="handled">
      <BlurTargetView
        ref={blurTarget}
        testID={ACTIONSHEET_PART.BODY}
        style={[
          // Starts at the header's foot and scrolls under it.
          { paddingTop: headerHeight() },
          unpadded
            ? undefined
            : { paddingHorizontal: getTokenValue("$screen", "space"), paddingBottom },
        ]}>
        {children}
      </BlurTargetView>
    </BottomSheetScrollView>
  );
};
ActionsheetContent.displayName = "ActionsheetContent";

// --- ActionsheetFrame ---

// Bounds below the header for content with its own scroll view, unscrolled.
// Fills the sheet, so the sheet needs fixed snap points: it has no own height.
const ActionsheetFrame = ({ children }: PropsWithChildren) => {
  const blurTarget = use(BlurTargetContext);
  return (
    <BlurTargetView
      ref={blurTarget}
      testID={ACTIONSHEET_PART.FRAME}
      style={[
        StyleSheet.absoluteFill,
        { paddingTop: headerHeight(), paddingHorizontal: getTokenValue("$screen", "space") },
      ]}>
      {children}
    </BlurTargetView>
  );
};

ActionsheetFrame.displayName = "ActionsheetFrame";

// --- ActionsheetHero ---

/** A sheet's hero; it fades in as the sheet starts to rise. */
const ActionsheetHero = ({ children }: PropsWithChildren) => {
  const reduced = useReducedMotion();
  const opacity = useSharedValue(reduced ? 1 : 0);

  useEffect(() => {
    if (!reduced) opacity.set(withTiming(1, HERO_FADE));
  }, [reduced, opacity]);

  const faded = useAnimatedStyle(() => ({ opacity: opacity.get() }));
  return (
    <Animated.View testID={ACTIONSHEET_PART.HERO} style={faded}>
      {children}
    </Animated.View>
  );
};

// --- ActionsheetTitle ---

/** The sheet's heading, text only; reader focus lands here once it is up. */
const ActionsheetTitle: React.FC<{ children?: React.ReactNode }> = ({ children }) => (
  <RNView ref={use(TitleContext)} accessible accessibilityRole="header">
    {children}
  </RNView>
);
ActionsheetTitle.displayName = "ActionsheetTitle";

// --- ActionsheetCloseButton ---

/** The sheet's own close control; the caller places it. */
const ActionsheetCloseButton = ({ onPress, ...placement }: PressableProps) => {
  const { t } = useTranslation();
  return (
    <Pressable
      testID={ACTIONSHEET_PART.CLOSE}
      accessibilityRole="button"
      accessibilityLabel={t("common.close")}
      onPress={onPress}
      alignItems="center"
      justifyContent="center"
      borderRadius="$pill"
      pressStyle={{ opacity: 1, backgroundColor: "$pressed" }}
      {...placement}>
      <Icon as={X} size="md" color="$muted" />
    </Pressable>
  );
};

// --- ActionsheetDragIndicatorWrapper / ActionsheetDragIndicator ---
// gorhom renders the drag handle, so these are no-ops kept for API compatibility.

const ActionsheetDragIndicatorWrapper: React.FC<{ children?: React.ReactNode }> = () => null;
ActionsheetDragIndicatorWrapper.displayName = "ActionsheetDragIndicatorWrapper";

const ActionsheetDragIndicator: React.FC = () => null;
ActionsheetDragIndicator.displayName = "ActionsheetDragIndicator";

// --- ActionsheetItem ---

const ActionsheetItem = styled(View, {
  name: "ActionsheetItem",
  role: "button",
  // A View carrying a role is not yet an accessibility element.
  accessible: true,
  flexDirection: "row",
  alignItems: "center",
  minHeight: 44,
  paddingVertical: "$3",
  paddingHorizontal: "$2",
  borderRadius: "$2",
  gap: "$3",
  pressStyle: {
    backgroundColor: "$quietTint",
  },
  focusStyle: FOCUS_RING,
});

// --- ActionsheetItemText ---

const ActionsheetItemTextFrame = styled(TamaguiText, {
  name: "ActionsheetItemText",
  fontFamily: "$body",
  color: "$fg",
});

// Item copy is 14px ($3) chrome; the app text-scale multiplies it and the OS
// scale stays off (the app owns text size).
const ITEM_FONT_SIZE = 14;

type ActionsheetItemTextWrapperProps = GetProps<typeof ActionsheetItemTextFrame>;

const ActionsheetItemText = React.forwardRef<
  React.ComponentRef<typeof ActionsheetItemTextFrame>,
  ActionsheetItemTextWrapperProps
>(({ fontSize, ...props }, ref) => {
  const m = useTextScale();
  const base = typeof fontSize === "number" ? fontSize : ITEM_FONT_SIZE;
  return (
    <ActionsheetItemTextFrame ref={ref} {...props} fontSize={base * m} allowFontScaling={false} />
  );
});
ActionsheetItemText.displayName = "ActionsheetItemText";

// --- ActionsheetIcon ---

type ActionsheetIconProps = {
  as: React.ComponentType<{ size?: number; color?: string }>;
  size?: number;
  color?: string;
};

const ActionsheetIcon: React.FC<ActionsheetIconProps> = ({
  as: IconComponent,
  size = 20,
  color = "$fg",
}) => <IconComponent size={size} color={useThemeColor(color)} />;
ActionsheetIcon.displayName = "ActionsheetIcon";

// --- ActionsheetFlatList ---
// A plain FlatList for consumers that render a list outside an Actionsheet sheet.

const ActionsheetFlatList = FlatList;

// --- ActionsheetScrollView ---
// Passthrough: ActionsheetContent is already the BottomSheetScrollView, so this
// just renders its children inline (kept for API compatibility with consumers).

const ActionsheetScrollView: React.FC<{ children?: React.ReactNode }> = ({ children }) => (
  <>{children}</>
);
ActionsheetScrollView.displayName = "ActionsheetScrollView";

// --- Types ---

type ActionsheetItemProps = GetProps<typeof ActionsheetItem>;
type ActionsheetItemTextProps = ActionsheetItemTextWrapperProps;

export {
  ANDROID_READER_FOCUS_SETTLE_MS,
  Actionsheet,
  ActionsheetBackdrop,
  ActionsheetCloseButton,
  ActionsheetContent,
  ActionsheetFrame,
  ActionsheetOverlay,
  ActionsheetDragIndicatorWrapper,
  ActionsheetDragIndicator,
  ActionsheetItem,
  ActionsheetItemText,
  ActionsheetIcon,
  ActionsheetFlatList,
  ActionsheetHero,
  ActionsheetScrollView,
  ActionsheetTitle,
  ModalLayer,
  TitleContext as ActionsheetTitleTarget,
  useActionsheetOpen,
  useActionsheetTitle,
};
export type {
  ActionsheetProps,
  ActionsheetContentProps,
  ActionsheetItemProps,
  ActionsheetItemTextProps,
  ActionsheetIconProps,
};
