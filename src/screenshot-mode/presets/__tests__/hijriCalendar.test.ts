import { HIJRI_CALENDAR_PRESET } from "@/constants/Screenshot";
import { HIJRI_DATE_PARAM } from "@/constants/HijriConverter";
import { getPreset } from "@/screenshot-mode/presets";
import { hijriCalendarParams } from "@/screenshot-mode/presets/hijri-calendar";

describe("hijri-calendar presets", () => {
  it("opens Dhu al-Hijjah 1447 with the day of Arafah picked", () => {
    const seed = getPreset("hijri-calendar", HIJRI_CALENDAR_PRESET.DHUL_HIJJAH_1447_ARAFAH);
    if (seed === null) throw new Error("missing preset");
    expect(hijriCalendarParams(seed)).toEqual({
      [HIJRI_DATE_PARAM.YEAR]: "1447",
      [HIJRI_DATE_PARAM.MONTH]: "12",
      [HIJRI_DATE_PARAM.DAY]: "9",
    });
  });

  it("opens today's month for the default preset", () => {
    const seed = getPreset("hijri-calendar", HIJRI_CALENDAR_PRESET.DEFAULT);
    expect(seed).toEqual({});
    expect(seed && hijriCalendarParams(seed)).toBeUndefined();
  });
});
