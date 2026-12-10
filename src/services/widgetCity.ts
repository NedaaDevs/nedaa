import type { TFunction } from "i18next";

import { storedPlace } from "@/hooks/usePlace";
import i18n from "@/localization/i18n";
import { AppLogger } from "@/utils/appLogger";

const log = AppLogger.create("widgets");

// The city as Today's header names it, for the widgets' footers.
// A failed lookup leaves the footer without a city; the times still sync.
export const widgetCity = (t: TFunction): string => {
  try {
    return storedPlace(t, i18n.language).city ?? "";
  } catch (e) {
    log.w("Sync", `widget city lookup failed: ${e instanceof Error ? e.message : String(e)}`);
    return "";
  }
};
