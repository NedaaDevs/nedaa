import type { ParseKeys } from "i18next";
import {
  AlarmClock,
  Bell,
  CirclePlus,
  FileText,
  Globe,
  Info,
  LayoutGrid,
  MapPin,
  MessageSquareText,
  SlidersHorizontal,
  Sun,
} from "lucide-react-native";

import type { IconProps } from "@/components/ui/icon";
import { BACK_DESTINATION, type BackDestination } from "@/constants/BackDestinations";
import { SETTINGS_ROW, type SettingsRowId } from "@/constants/SettingsRoot";

type SettingsRowTarget = {
  /** One glyph per destination, wherever a link to it is drawn. */
  icon: IconProps["as"];
} & (
  | {
      destination: BackDestination;
      /** Nested pages shown under this row. */
      pages?: readonly BackDestination[];
      /** The row's name when it differs from the screen's own title. */
      titleKey?: ParseKeys;
    }
  // A row that opens no screen of ours names itself.
  | { destination?: undefined; titleKey: ParseKeys }
);

export const SETTINGS_DEFAULT_PAGE = BACK_DESTINATION.SETTINGS_PREFERENCES;

/** Where each Settings root row leads, and what it is called. */
export const SETTINGS_ROWS: Record<SettingsRowId, SettingsRowTarget> = {
  [SETTINGS_ROW.PREFERENCES]: {
    destination: SETTINGS_DEFAULT_PAGE,
    pages: [BACK_DESTINATION.SETTINGS_TEXT_SIZE],
    icon: FileText,
  },
  [SETTINGS_ROW.APPEARANCE]: {
    destination: BACK_DESTINATION.SETTINGS_THEME,
    icon: Sun,
  },
  [SETTINGS_ROW.LANGUAGE]: {
    destination: BACK_DESTINATION.SETTINGS_LANGUAGE,
    icon: Globe,
  },
  [SETTINGS_ROW.LOCATION]: {
    destination: BACK_DESTINATION.SETTINGS_LOCATION,
    pages: [BACK_DESTINATION.SETTINGS_LOCATION_PICKER],
    icon: MapPin,
  },
  // Same glyph as the prayer sheet's Adjustment row, which opens this screen.
  [SETTINGS_ROW.CALCULATION]: {
    destination: BACK_DESTINATION.SETTINGS_PROVIDER,
    pages: [BACK_DESTINATION.SETTINGS_HIJRI],
    icon: SlidersHorizontal,
  },
  // The phone's prompt or its settings page.
  [SETTINGS_ROW.NOTIFICATIONS]: {
    titleKey: "settings.notification.title",
    icon: Bell,
  },
  [SETTINGS_ROW.ALARMS]: {
    destination: BACK_DESTINATION.SETTINGS_ALARM,
    pages: [BACK_DESTINATION.SETTINGS_ALARM_EDITOR],
    icon: AlarmClock,
  },
  [SETTINGS_ROW.ATHKAR]: {
    destination: BACK_DESTINATION.SETTINGS_ATHKAR,
    pages: [BACK_DESTINATION.SETTINGS_ATHKAR_AUDIO, BACK_DESTINATION.SETTINGS_ATHKAR_LOOK],
    icon: CirclePlus,
  },
  [SETTINGS_ROW.WIDGETS]: {
    destination: BACK_DESTINATION.SETTINGS_WIDGETS,
    icon: LayoutGrid,
  },
  [SETTINGS_ROW.FEEDBACK]: {
    destination: BACK_DESTINATION.SETTINGS_FEEDBACK,
    icon: MessageSquareText,
  },
  [SETTINGS_ROW.ABOUT]: {
    destination: BACK_DESTINATION.SETTINGS_ABOUT,
    pages: [
      BACK_DESTINATION.SETTINGS_PRIVACY,
      BACK_DESTINATION.SETTINGS_ACKNOWLEDGEMENTS,
      BACK_DESTINATION.SETTINGS_HELP,
    ],
    icon: Info,
  },
};

export const SETTINGS_PAGES = Object.values(SETTINGS_ROWS).flatMap((row) =>
  row.destination ? [row.destination, ...(row.pages ?? [])] : []
);
