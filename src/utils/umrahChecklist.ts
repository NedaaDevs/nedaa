import { PRE_UMRAH_CHECKLIST } from "@/constants/UmrahChecklist";

/** How many of the pre-travel items are ticked. */
export const checklistDone = (ticked: Record<string, boolean>): number =>
  PRE_UMRAH_CHECKLIST.filter((item) => ticked[item.id] === true).length;
