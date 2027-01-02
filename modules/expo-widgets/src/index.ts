import { requireOptionalNativeModule, Platform } from "expo-modules-core";

const NativeModule = requireOptionalNativeModule("ExpoWidgets");

export type WidgetType =
  | "prayer"
  | "prayer_small"
  | "prayer_medium"
  | "prayer_large"
  | "athkar"
  | "athkar_medium"
  | "qada"
  | "qada_medium"
  | "prayer_athkar"
  | "important_days"
  | "all_prayers"
  | "suhoor_iftar"
  | "hijri_date"
  | "places";

export function isPinningSupported(): boolean {
  if (Platform.OS !== "android" || !NativeModule) return false;
  return NativeModule.isPinningSupported();
}

export function getAvailableWidgets(): WidgetType[] {
  if (Platform.OS !== "android" || !NativeModule) return [];
  return NativeModule.getAvailableWidgets();
}

export async function pinWidget(widgetType: WidgetType): Promise<boolean> {
  if (Platform.OS !== "android" || !NativeModule) return false;
  return NativeModule.pinWidget(widgetType);
}

// Re-render all placed Android widgets now; call after widget-relevant data writes.
export async function refreshAllWidgets(): Promise<void> {
  if (Platform.OS !== "android" || !NativeModule) return;
  return NativeModule.refreshAllWidgets();
}

// False when the native module is absent (stale dev client or bad build), in which
// case every call below is a silent no-op.
export const isWidgetsModuleAvailable = (): boolean => NativeModule != null;

// 0 when no widget has rendered yet.
export const getWidgetLastRenderedAt = (): number => {
  if (Platform.OS !== "android" || !NativeModule) return 0;
  return NativeModule.getWidgetLastRenderedAt();
};

export const getPlacedWidgetCount = (): number => {
  if (Platform.OS !== "android" || !NativeModule) return 0;
  return NativeModule.getPlacedWidgetCount();
};

export function isBatteryOptimizationDisabled(): boolean {
  if (Platform.OS !== "android" || !NativeModule) return true;
  return NativeModule.isBatteryOptimizationDisabled();
}

export function requestDisableBatteryOptimization(): boolean {
  if (Platform.OS !== "android" || !NativeModule) return false;
  return NativeModule.requestDisableBatteryOptimization();
}

export const isPersistentNotificationEnabled = (): boolean => {
  if (Platform.OS !== "android" || !NativeModule) return false;
  return NativeModule.isPersistentNotificationEnabled();
};

// Whether the prayer widget shows its countdown near a prayer. On unless the user turned it off.
export const isShowTimerEnabled = (): boolean => {
  if (Platform.OS !== "android" || !NativeModule) return true;
  return NativeModule.isShowTimerEnabled();
};

// Stores the choice and redraws the placed prayer widgets. Resolves false when it was not saved.
export const setShowTimerEnabled = async (enabled: boolean): Promise<boolean> => {
  if (Platform.OS !== "android" || !NativeModule) return false;
  return NativeModule.setShowTimerEnabled(enabled);
};

// Whether widgets use the language chosen in the app instead of the phone's. Off unless turned on.
export const isAppLanguageEnabled = (): boolean => {
  if (Platform.OS !== "android" || !NativeModule) return false;
  return NativeModule.isAppLanguageEnabled();
};

// Stores the choice and redraws every placed widget. Resolves false when it was not saved.
export const setAppLanguageEnabled = async (enabled: boolean): Promise<boolean> => {
  if (Platform.OS !== "android" || !NativeModule) return false;
  return NativeModule.setAppLanguageEnabled(enabled);
};

// Whether the phone can colour widgets with its own dynamic colours (Android 12 and later).
export const isPhoneColoursSupported = (): boolean => {
  if (Platform.OS !== "android" || !NativeModule) return false;
  return NativeModule.isPhoneColoursSupported();
};

// Whether widgets use the phone's colours instead of the sky. Off unless turned on.
export const isPhoneColoursEnabled = (): boolean => {
  if (Platform.OS !== "android" || !NativeModule) return false;
  return NativeModule.isPhoneColoursEnabled();
};

// Stores the choice and redraws every placed widget. Resolves false when it was not saved.
export const setPhoneColoursEnabled = async (enabled: boolean): Promise<boolean> => {
  if (Platform.OS !== "android" || !NativeModule) return false;
  return NativeModule.setPhoneColoursEnabled(enabled);
};

// Resolves false when the system will not show the notification, so the caller can undo the
// switch rather than leave it reading on with nothing in the shade.
export const setPersistentNotificationEnabled = async (enabled: boolean): Promise<boolean> => {
  if (Platform.OS !== "android" || !NativeModule) return false;
  return NativeModule.setPersistentNotificationEnabled(enabled);
};
