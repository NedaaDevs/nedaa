import {
  createContext,
  use,
  type PropsWithChildren,
  type ReactNode,
  type RefObject,
  useCallback,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
} from "react";
import {
  type HostInstance,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
  type ViewInstance,
} from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { useTranslation } from "react-i18next";
import { X } from "lucide-react-native";
import { useSharedValue } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  BottomSheetModal,
  BottomSheetScrollView,
  BottomSheetView,
  BottomSheetBackdrop,
  type BottomSheetBackdropProps,
  type BottomSheetModalProps,
} from "@gorhom/bottom-sheet";

import { ANDROID_READER_FOCUS_SETTLE_MS, ModalLayer } from "@/components/ui/actionsheet";
import { useCoverApp } from "@/components/ui/actionsheet/cover";
import { sheetMargins, type DialogHalf } from "@/components/ui/actionsheet/presentation";
import { useFoldedSheet } from "@/components/ui/actionsheet/useFoldedSheet";
import { sheetSideMargins, useSheetTopInset } from "@/components/ui/sheet-chrome";
import { Pressable } from "@/components/ui/pressable";
import { VStack } from "@/components/ui/vstack";
import { EXPANDED_WIDTH } from "@/constants/ExpandedWidth";
import { QURAN_THEME_COLORS } from "@/constants/Quran";
import { PlatformType } from "@/enums/app";
import { QuranThemeType } from "@/enums/quran";
import { ReaderSheetSize } from "@/enums/quranReader";
import { RTLContext, useRTL } from "@/contexts/RTLContext";
import { useThemeColor } from "@/components/ui/theme-color";
import { useDismissOnBack } from "@/hooks/useDismissOnBack";
import { focusOn, restoreFocusOn } from "@/utils/accessibilityFocus";
import { AppLogger } from "@/utils/appLogger";

const log = AppLogger.create("quran");

interface ReaderBottomSheetProps {
  // Controlled by mount/unmount: the caller renders this while open; it presents on
  // mount and calls onClose when gorhom finishes dismissing (swipe, backdrop, back).
  open?: boolean;
  onClose: () => void;
  quranTheme: QuranThemeType;
  // How the sheet takes its height; a TALL sheet's content scrolls itself.
  size?: ReaderSheetSize;
  // At most a dialog wide, centred on a wide window; edge to edge otherwise.
  capped?: boolean;
  // The half beside an upright fold; under a level one a TALL sheet stands below.
  foldHalf?: DialogHalf;
  // Identifies the sheet in the diagnostic log (present/settle/dismiss sequence).
  name?: string;
  // Swipe-down-to-close. Off while a sub-view is shown so the sub-view's own
  // drag-to-go-back owns the vertical gesture instead of dismissing the whole sheet.
  enablePanDownToClose?: boolean;
  // Keeps a screen reader inside the sheet; its escape gesture closes it.
  modal?: boolean;
  // Where a screen reader's focus goes once the sheet is up, such as its title.
  initialFocus?: RefObject<HostInstance | null>;
  // Where a modal sheet hands a screen reader back once it closes.
  finalFocus?: RefObject<HostInstance | null>;
  children: React.ReactNode;
}

type ReaderPanelFocus = {
  finalFocus?: RefObject<HostInstance | null>;
  pageFocus?: RefObject<HostInstance | null>;
};

// The route scopes this opt-in to Engine Settings.
export const ReaderBesideContext = createContext<ReaderPanelFocus | null>(null);

// Inside a panel, whose native window covers a detent sheet; a sheet opens over it.
const InPanelContext = createContext(false);

export const READER_PANEL_PART = {
  SURFACE: "reader-beside-surface",
  WINDOW: "reader-panel-window",
  BACKDROP: "reader-beside-backdrop",
} as const;

const PANEL_WIDTH = 400;
const PANEL_BACKDROP = "rgba(0,0,0,0.4)";

const PanelPlacement = { BESIDE: "beside", CENTRED: "centred" } as const;
// eslint-disable-next-line @typescript-eslint/no-redeclare -- value + type share one name (const-as-const idiom)
type PanelPlacement = (typeof PanelPlacement)[keyof typeof PanelPlacement];

type ReaderBesidePanelProps = PropsWithChildren<
  ReaderPanelFocus & {
    quranTheme?: QuranThemeType;
    ink: string;
    onClose: () => void;
    onShow?: () => void;
    /** Takes focus when the panel opens; the close button does otherwise. */
    initialFocus?: RefObject<HostInstance | null>;
  }
>;

const ReaderPanel = ({
  placement,
  quranTheme,
  ink,
  onClose,
  onShow,
  finalFocus,
  pageFocus,
  initialFocus,
  children,
}: ReaderBesidePanelProps & { placement: PanelPlacement }) => {
  const { t } = useTranslation();
  const { direction, isRTL } = useRTL();
  const insets = useSafeAreaInsets();
  const closeRef = useRef<ViewInstance>(null);
  const appBackground = useThemeColor("$bg");
  const background = quranTheme ? QURAN_THEME_COLORS[quranTheme].background : appBackground;

  const restore = useEffectEvent(() => restoreFocusOn(finalFocus?.current ?? pageFocus?.current));
  useEffect(
    () => () => {
      if (Platform.OS === PlatformType.ANDROID) {
        setTimeout(restore, ANDROID_READER_FOCUS_SETTLE_MS);
      } else {
        requestAnimationFrame(restore);
      }
    },
    []
  );

  const surface =
    placement === PanelPlacement.BESIDE
      ? ({
          testID: READER_PANEL_PART.SURFACE,
          position: "absolute",
          top: insets.top,
          bottom: insets.bottom,
          end: isRTL ? insets.left : insets.right,
          width: PANEL_WIDTH,
          maxWidth: "100%",
        } as const)
      : ({
          testID: READER_PANEL_PART.WINDOW,
          marginTop: insets.top,
          marginBottom: insets.bottom,
          flexShrink: 1,
          width: "100%",
          maxWidth: EXPANDED_WIDTH.DIALOG,
        } as const);

  // The dialog owns keyboard resizing independently of the reader window.
  return (
    <Modal
      animationType="none"
      transparent
      statusBarTranslucent
      navigationBarTranslucent
      supportedOrientations={[
        "portrait",
        "portrait-upside-down",
        "landscape-left",
        "landscape-right",
      ]}
      onRequestClose={onClose}
      onShow={() => {
        if (onShow) onShow();
        else focusOn(initialFocus?.current ?? closeRef.current);
      }}>
      <GestureHandlerRootView style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
        <Pressable
          testID={READER_PANEL_PART.BACKDROP}
          accessible={false}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          accessibilityRole="button"
          accessibilityLabel={t("a11y.dismiss")}
          onPress={onClose}
          style={[StyleSheet.absoluteFill, { backgroundColor: PANEL_BACKDROP }]}
        />
        <VStack
          {...surface}
          accessibilityViewIsModal
          onAccessibilityEscape={onClose}
          style={{ direction, backgroundColor: background }}
          borderRadius="$sheet"
          overflow="hidden"
          padding="$inline">
          <Pressable
            ref={closeRef}
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel={t("common.close")}
            alignSelf="flex-end"
            alignItems="center"
            justifyContent="center">
            <X size={24} color={ink} />
          </Pressable>
          <InPanelContext value={true}>{children}</InPanelContext>
        </VStack>
      </GestureHandlerRootView>
    </Modal>
  );
};

export const ReaderBesidePanel = (props: ReaderBesidePanelProps) => (
  <ReaderPanel {...props} placement={PanelPlacement.BESIDE} />
);

const SCROLL_SNAP_POINTS = ["85%"];

// Paper-themed reader bottom sheet on @gorhom/bottom-sheet. Owns all gorhom wiring:
// present/dismiss driven by `open`, swipe/backdrop dismiss, and Android hardware back
// (gorhom has none of its own). Stacks naturally — each open sheet is a modal in the
// provider's stack and its back handler wins by reverse-registration order.
const ReaderDetentSheet = ({
  open = true,
  onClose,
  quranTheme,
  size = ReaderSheetSize.FIT,
  capped = false,
  foldHalf,
  name = "sheet",
  enablePanDownToClose = true,
  modal = false,
  initialFocus,
  finalFocus,
  children,
}: ReaderBottomSheetProps) => {
  const c = QURAN_THEME_COLORS[quranTheme];
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const topInset = useSheetTopInset();
  const rtl = useRTL();
  const folded = useFoldedSheet(foldHalf);
  const ref = useRef<BottomSheetModal>(null);

  // Drive present/dismiss off `open` so both mounting styles work: callers that
  // mount/unmount the sheet (open stays true) and callers that keep it mounted and
  // toggle `open`. Never dismiss before the first present — calling gorhom's
  // dismiss() on a never-presented modal wedges its state so the later present()
  // is swallowed. gorhom's onDismiss still fires onClose for swipe/backdrop/back.
  const hasPresented = useRef(false);
  // Set when gorhom closed the sheet itself; a dismiss() on the gone modal
  // would fire onDismiss, and so onClose, a second time.
  const dismissedBySheet = useRef(false);
  // Set while the effect's own dismiss() runs, so its onDismiss is not a swipe.
  const dismissedByProp = useRef(false);
  useEffect(() => {
    if (open) {
      // What they hold belongs to the last showing.
      dismissedBySheet.current = false;
      dismissedByProp.current = false;
      hasPresented.current = true;
      log.d("sheet", `${name}: present()`);
      ref.current?.present();
    } else if (hasPresented.current) {
      if (dismissedBySheet.current) {
        dismissedBySheet.current = false;
      } else {
        log.d("sheet", `${name}: dismiss()`);
        dismissedByProp.current = true;
        ref.current?.dismiss();
      }
    }
  }, [open, name]);

  useDismissOnBack(open, () => {
    log.d("sheet", `${name}: back`);
    ref.current?.dismiss();
  });

  // Focus moves in once per presentation, not on each detent change.
  const focused = useRef(false);
  useEffect(() => {
    if (!open) focused.current = false;
  }, [open]);

  // Up from its first settle until dismissed; TalkBack skips the app meanwhile.
  const [shown, setShown] = useState(false);
  useCoverApp(modal && shown);
  // Owed from a modal close until the opener has the screen reader again.
  const handBack = useRef(false);
  const [dismissals, setDismissals] = useState(0);
  const latestFinal = useRef(finalFocus);
  useEffect(() => {
    latestFinal.current = finalFocus;
  });
  // Runs after the commit that removes the layer, or after the screen unmounts it.
  // Returns Android's pending hand-back, so a sheet that stays can drop it.
  const settleHandBack = useCallback(() => {
    if (!handBack.current) return undefined;
    handBack.current = false;
    const restore = () => restoreFocusOn(latestFinal.current?.current);
    if (Platform.OS === PlatformType.ANDROID)
      return setTimeout(restore, ANDROID_READER_FOCUS_SETTLE_MS);
    restore();
    return undefined;
  }, []);
  useEffect(() => {
    const pending = settleHandBack();
    return () => clearTimeout(pending);
  }, [dismissals, settleHandBack]);
  useEffect(
    () => () => {
      settleHandBack();
    },
    [settleHandBack]
  );
  // The modal layer holds backdrop and sheet beside the app, so VoiceOver
  // skips the reader behind it.
  const fade = useSharedValue(1);
  const renderLayer = useCallback(
    ({ children: layer }: PropsWithChildren) => <ModalLayer fade={fade}>{layer}</ModalLayer>,
    [fade]
  );

  const renderBackdrop = useCallback(
    (props: BottomSheetBackdropProps) => (
      <BottomSheetBackdrop
        {...props}
        appearsOnIndex={0}
        disappearsOnIndex={-1}
        opacity={0.45}
        pressBehavior="close"
      />
    ),
    []
  );

  // One entry per size, so a new size fails the build until it is drawn.
  const sizing: Record<ReaderSheetSize, Partial<BottomSheetModalProps>> = {
    [ReaderSheetSize.FIT]: { enableDynamicSizing: true },
    [ReaderSheetSize.TALL]: {
      snapPoints: folded.maxHeight === undefined ? SCROLL_SNAP_POINTS : [folded.maxHeight],
      enableDynamicSizing: false,
    },
    [ReaderSheetSize.FIT_THEN_SCROLL]: { enableDynamicSizing: true, topInset },
  };
  const fitPadding = { paddingHorizontal: 16, paddingBottom: Math.max(insets.bottom, 16) + 8 };
  const body: Record<ReaderSheetSize, ReactNode> = {
    // Fit-to-content: BottomSheetView reports its height so enableDynamicSizing
    // can size the sheet. A plain View doesn't measure and collapses to zero.
    [ReaderSheetSize.FIT]: (
      <BottomSheetView style={{ direction: rtl.direction, ...fitPadding }}>
        {children}
      </BottomSheetView>
    ),
    // Fixed-height frame; the consumer's BottomSheetScrollView fills it.
    [ReaderSheetSize.TALL]: (
      <View style={{ flex: 1, direction: rtl.direction, paddingHorizontal: 16 }}>{children}</View>
    ),
    // gorhom sizes the sheet to this content, up to topInset.
    [ReaderSheetSize.FIT_THEN_SCROLL]: (
      <BottomSheetScrollView
        style={{ direction: rtl.direction }}
        contentContainerStyle={fitPadding}>
        {children}
      </BottomSheetScrollView>
    ),
  };

  return (
    <BottomSheetModal
      ref={ref}
      enablePanDownToClose={enablePanDownToClose}
      // While a sub-view is shown, its own drag-to-go-back owns vertical gestures, so
      // gorhom must not also drive the sheet from the handle or content.
      enableHandlePanningGesture={enablePanDownToClose}
      enableContentPanningGesture={enablePanDownToClose}
      onDismiss={() => {
        if (dismissedByProp.current) dismissedByProp.current = false;
        else dismissedBySheet.current = true;
        log.d("sheet", `${name}: onDismiss`);
        setShown(false);
        if (modal) {
          handBack.current = true;
          setDismissals((count) => count + 1);
        }
        onClose();
      }}
      // A present() with no following "index → 0" means the modal was swallowed
      // (a wedged provider) — the signature of the dead-sheet bug.
      onChange={(index) => {
        log.d("sheet", `${name}: index → ${index}`);
        if (index >= 0) setShown(true);
        if (index >= 0 && !focused.current) {
          focused.current = true;
          focusOn(initialFocus?.current);
        }
      }}
      // Keep lower sheets mounted/presented underneath (real stack). The default
      // "switch" minimizes the sheet below, firing its onDismiss → onClose, which
      // would unmount the action sheet (and its child Share sheet) on open.
      stackBehavior="push"
      keyboardBehavior="interactive"
      keyboardBlurBehavior="restore"
      android_keyboardInputMode="adjustResize"
      backdropComponent={renderBackdrop}
      containerComponent={modal ? renderLayer : undefined}
      style={
        folded.margins ??
        (capped ? sheetMargins(width, insets, rtl.isRTL) : sheetSideMargins(insets, rtl.isRTL))
      }
      backgroundStyle={{ backgroundColor: c.background }}
      handleIndicatorStyle={{ backgroundColor: c.frameColor }}
      {...sizing[size]}>
      <RTLContext value={rtl}>{body[size]}</RTLContext>
    </BottomSheetModal>
  );
};

const ReaderBottomSheet = (props: ReaderBottomSheetProps) => {
  const beside = use(ReaderBesideContext);
  const inPanel = use(InPanelContext);
  if (!beside && !inPanel) return <ReaderDetentSheet {...props} />;
  if (props.open === false) return null;
  const colors = QURAN_THEME_COLORS[props.quranTheme];
  return (
    <ReaderBesideContext value={null}>
      <ReaderPanel
        {...beside}
        placement={beside ? PanelPlacement.BESIDE : PanelPlacement.CENTRED}
        finalFocus={props.finalFocus}
        initialFocus={props.initialFocus}
        quranTheme={props.quranTheme}
        ink={colors.headerColor}
        onClose={props.onClose}>
        <ScrollView contentContainerStyle={{ flexGrow: 1 }}>
          <VStack paddingHorizontal="$inline">{props.children}</VStack>
        </ScrollView>
      </ReaderPanel>
    </ReaderBesideContext>
  );
};

export default ReaderBottomSheet;
