import {
  type PropsWithChildren,
  type ReactNode,
  type RefObject,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { BackHandler, type HostInstance, Platform, View } from "react-native";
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
import { sheetSideMargins, useSheetTopInset } from "@/components/ui/sheet-chrome";
import { QURAN_THEME_COLORS } from "@/constants/Quran";
import { PlatformType } from "@/enums/app";
import { QuranThemeType } from "@/enums/quran";
import { ReaderSheetSize } from "@/enums/quranReader";
import { RTLContext, useRTL } from "@/contexts/RTLContext";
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

const SCROLL_SNAP_POINTS = ["85%"];

// Paper-themed reader bottom sheet on @gorhom/bottom-sheet. Owns all gorhom wiring:
// present/dismiss driven by `open`, swipe/backdrop dismiss, and Android hardware back
// (gorhom has none of its own). Stacks naturally — each open sheet is a modal in the
// provider's stack and its back handler wins by reverse-registration order.
const ReaderBottomSheet = ({
  open = true,
  onClose,
  quranTheme,
  size = ReaderSheetSize.FIT,
  name = "sheet",
  enablePanDownToClose = true,
  modal = false,
  initialFocus,
  finalFocus,
  children,
}: ReaderBottomSheetProps) => {
  const c = QURAN_THEME_COLORS[quranTheme];
  const insets = useSafeAreaInsets();
  const topInset = useSheetTopInset();
  const rtl = useRTL();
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

  // Only while open: hardware back dismisses this sheet instead of navigating.
  // Returning true consumes the event; reverse-registration means a stacked top
  // sheet's handler runs first, so back pops one level at a time. Gating on `open`
  // keeps an always-mounted-but-closed sheet from swallowing back.
  useEffect(() => {
    if (!open) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      log.d("sheet", `${name}: back`);
      ref.current?.dismiss();
      return true;
    });
    return () => sub.remove();
  }, [open, name]);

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
    [ReaderSheetSize.TALL]: { snapPoints: SCROLL_SNAP_POINTS, enableDynamicSizing: false },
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
      style={sheetSideMargins(insets, rtl.isRTL)}
      backgroundStyle={{ backgroundColor: c.background }}
      handleIndicatorStyle={{ backgroundColor: c.frameColor }}
      {...sizing[size]}>
      <RTLContext value={rtl}>{body[size]}</RTLContext>
    </BottomSheetModal>
  );
};

export default ReaderBottomSheet;
