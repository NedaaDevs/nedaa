import type { ComponentProps } from "react";
import { View, type ViewProps } from "react-native";
import { useTranslation } from "react-i18next";
import { type EdgeInsets, useSafeAreaInsets } from "react-native-safe-area-context";
import { getTokenValue } from "tamagui";
import {
  BottomSheetBackdrop,
  BottomSheetHandle,
  type BottomSheetBackdropProps,
  type BottomSheetBackgroundProps,
  type BottomSheetModalProps,
} from "@gorhom/bottom-sheet";

import { sideMargins } from "@/components/ui/actionsheet/presentation";
import { SHEET_CHROME_PART } from "@/constants/SheetChrome";

// gorhom groups its content into one "Bottom Sheet" element by default.
export const UNGROUPED_CONTENT = {
  accessible: false,
  accessibilityLabel: null,
  accessibilityRole: null,
} as const satisfies Partial<BottomSheetModalProps>;

/** The space step a sheet keeps from the system bars. */
const SHEET_BAR_GAP = "$5";

/** gorhom's `topInset`: a tall body or the keyboard stops a sheet here. */
export const useSheetTopInset = () =>
  useSafeAreaInsets().top + getTokenValue(SHEET_BAR_GAP, "space");

/** A sheet's side margins: it stops at a side inset, such as a camera column. */
export const sheetSideMargins = (
  { left, right }: Pick<EdgeInsets, "left" | "right">,
  isRTL: boolean
) => sideMargins(left, right, isRTL);

/** A dialog's margin below: the top inset's, or more where the bottom bar is taller. */
export const useDialogBottomInset = () => {
  const { top, bottom } = useSafeAreaInsets();
  return Math.max(top, bottom) + getTokenValue(SHEET_BAR_GAP, "space");
};

/** The surface in backgroundStyle's colour, silent, rounded at $sheet. */
export const SheetBackground = ({
  pointerEvents,
  style,
  onLayout,
}: BottomSheetBackgroundProps & Pick<ViewProps, "onLayout">) => (
  <View
    testID={SHEET_CHROME_PART.BACKGROUND}
    pointerEvents={pointerEvents}
    onLayout={onLayout}
    style={[style, { borderRadius: getTokenValue("$sheet", "radius") }]}
  />
);

/** gorhom's handle without its English label, hint and role. */
export const SilentHandle = (props: ComponentProps<typeof BottomSheetHandle>) => (
  <BottomSheetHandle
    {...props}
    accessible={false}
    accessibilityLabel={null}
    accessibilityHint={null}
    accessibilityRole={null}
  />
);

type DismissBackdropProps = BottomSheetBackdropProps & {
  /** What a tap does; "none" holds the sheet while it is busy. */
  pressBehavior?: ComponentProps<typeof BottomSheetBackdrop>["pressBehavior"];
};

/** gorhom's backdrop, closing the sheet, named in the app's language. */
export const DismissBackdrop = ({ pressBehavior = "close", ...props }: DismissBackdropProps) => {
  const { t } = useTranslation();
  return (
    <BottomSheetBackdrop
      {...props}
      appearsOnIndex={0}
      disappearsOnIndex={-1}
      pressBehavior={pressBehavior}
      accessibilityLabel={t("a11y.dismiss")}
      // An empty hint makes gorhom speak its own English one.
      accessibilityHint={t("a11y.sheet.dismissHint")}
    />
  );
};
