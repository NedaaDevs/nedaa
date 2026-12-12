import { ATHKAR_TYPE } from "@/constants/Athkar";
import { useAthkarStore } from "@/stores/athkar";
import { toCounts, toSessionItems } from "@/utils/athkarSession";

/** The period's current dhikr is part-counted, or the pause after one holds. */
export const useAthkarCountInProgress = (): boolean =>
  useAthkarStore((s) => {
    if (s.advancePending) return true;
    const list = s.currentType === ATHKAR_TYPE.MORNING ? s.morningAthkarList : s.eveningAthkarList;
    const item = toSessionItems(list, s.settings.groupOrder)[s.currentAthkarIndex];
    if (!item) return false;
    const count = toCounts(s.currentProgress)[item.id] ?? 0;
    return count > 0 && count < item.target;
  });
