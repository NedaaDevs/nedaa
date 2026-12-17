import { TAJWEED_GUIDE_ID, TAJWEED_RULE_BY_INDEX } from "@/constants/tajweed";
import {
  TAJWEED_FAMILY,
  TAJWEED_FAMILY_SLOT,
  type TajweedFamily,
} from "@/constants/tajweedFamilies";
import { guideEntryById } from "@/services/guide-content";

const ruleOf = (family: TajweedFamily) => TAJWEED_RULE_BY_INDEX[TAJWEED_FAMILY_SLOT[family]];

describe("TAJWEED_RULE_BY_INDEX", () => {
  it("names each madd colour by the legend of the V4 print", () => {
    expect(ruleOf(TAJWEED_FAMILY.DARK_RED)).toBe(TAJWEED_GUIDE_ID.MADD_NECESSARY);
    expect(ruleOf(TAJWEED_FAMILY.RED)).toBe(TAJWEED_GUIDE_ID.MADD_OBLIGATORY);
    expect(ruleOf(TAJWEED_FAMILY.ORANGE)).toBe(TAJWEED_GUIDE_ID.MADD_PERMISSIBLE);
    expect(ruleOf(TAJWEED_FAMILY.GOLD)).toBe(TAJWEED_GUIDE_ID.MADD_NORMAL);
  });

  it("names every colour family", () => {
    for (const family of Object.values(TAJWEED_FAMILY)) {
      expect(ruleOf(family)).toBeDefined();
    }
  });

  it("maps every slot to an entry of the guide", () => {
    for (const id of Object.values(TAJWEED_RULE_BY_INDEX)) {
      expect(guideEntryById(id)).toBeDefined();
    }
  });
});
