import { AppLocale } from "@/enums/app";
import { PRE_CHECKLIST_ID, type PreChecklistId } from "@/enums/umrah";
import type { PreChecklistItem } from "@/types/umrah";

/** Each item's text, by its id, so an item without its text fails the build. */
export const PRE_CHECKLIST_TITLE: Record<PreChecklistId, string> = {
  [PRE_CHECKLIST_ID.ID_DOCUMENTS]: "umrah.prepare.checklist.idDocuments",
  [PRE_CHECKLIST_ID.NUSUK_PERMIT]: "umrah.prepare.checklist.nusukPermit",
  [PRE_CHECKLIST_ID.MEDICATIONS]: "umrah.prepare.checklist.medications",
  [PRE_CHECKLIST_ID.EMERGENCY_MEDS]: "umrah.prepare.checklist.emergencyMeds",
  [PRE_CHECKLIST_ID.COMFORTABLE_SHOES]: "umrah.prepare.checklist.comfortableShoes",
  [PRE_CHECKLIST_ID.WATER_BOTTLE]: "umrah.prepare.checklist.waterBottle",
  [PRE_CHECKLIST_ID.PHONE_CHARGED]: "umrah.prepare.checklist.phoneCharged",
  [PRE_CHECKLIST_ID.REST_WELL]: "umrah.prepare.checklist.restWell",
};

/** The pre-travel checklist, in the order it is shown. */
export const PRE_UMRAH_CHECKLIST: readonly PreChecklistItem[] = Object.values(PRE_CHECKLIST_ID).map(
  (id) => ({ id, titleKey: PRE_CHECKLIST_TITLE[id] })
);

const MINISTRY_BASE = "https://haj.gov.sa";
const MINISTRY_PATH = "/Awareness-Center/Awareness-Guides";

const MINISTRY_LOCALE_PREFIX: Record<AppLocale, string> = {
  [AppLocale.AR]: "/ar",
  [AppLocale.EN]: "/en",
  [AppLocale.MS]: "/ms",
  [AppLocale.UR]: "/ur",
};

/** The Ministry of Hajj and Umrah's awareness guides, in the app's language. */
export const getMinistryLink = (locale: AppLocale): string =>
  `${MINISTRY_BASE}${MINISTRY_LOCALE_PREFIX[locale]}${MINISTRY_PATH}`;
