import { act } from "@testing-library/react-native";

import { AppLocale } from "@/enums/app";
import i18n from "@/localization/i18n";
import { DURATION_JOIN, durationText } from "@/utils/durationText";

const t = i18n.t.bind(i18n);

afterEach(async () => {
  await act(() => i18n.changeLanguage(AppLocale.EN));
});

describe("a duration in words", () => {
  it("names only the parts above zero, and less than a minute for none", () => {
    expect(durationText(0, t)).toBe("less than a minute");
    expect(durationText(5, t)).toBe("5 minutes");
    expect(durationText(60, t)).toBe("1 hour");
    expect(durationText(65, t)).toBe("1 hour 5 minutes");
  });

  // Arabic numbers are written in Arabic-Indic digits.
  it.each([
    [65, "ساعة و٥ دقائق"],
    [121, "ساعتان ودقيقة"],
    [122, "ساعتان ودقيقتان"],
    [181, "٣ ساعات ودقيقة"],
    [60 * 11 + 11, "١١ ساعة و١١ دقيقة"],
    [60, "ساعة واحدة"],
    [2, "دقيقتان"],
    [0, "أقل من دقيقة"],
  ])("in Arabic, %i minutes read %s", async (minutes, words) => {
    await act(() => i18n.changeLanguage(AppLocale.AR));
    expect(durationText(minutes, t)).toBe(words);
    expect(durationText(minutes, t, DURATION_JOIN.SPOKEN)).toBe(words);
  });

  // Malay and Urdu have no joined form, so they keep their own words.
  it.each([
    [AppLocale.EN, 65, "1 hour 5 minutes"],
    [AppLocale.EN, 121, "2 hours 1 minute"],
    [AppLocale.EN, 661, "11 hours 1 minute"],
    [AppLocale.AR, 65, "ساعة و٥ دقائق"],
    [AppLocale.AR, 121, "ساعتان ودقيقة"],
    [AppLocale.AR, 661, "١١ ساعة ودقيقة"],
    [AppLocale.MS, 65, "1 jam 5 minit"],
    [AppLocale.MS, 121, "2 jam 1 minit"],
    [AppLocale.MS, 661, "11 jam 1 minit"],
    [AppLocale.UR, 65, "1 گھنٹہ 5 منٹ"],
    [AppLocale.UR, 121, "2 گھنٹے 1 منٹ"],
    [AppLocale.UR, 661, "11 گھنٹے 1 منٹ"],
  ])("in %s, %i minutes read %s", async (locale, minutes, words) => {
    await act(() => i18n.changeLanguage(locale));
    expect(durationText(minutes, t)).toBe(words);
    expect(durationText(minutes, t, DURATION_JOIN.SPOKEN)).toBe(words);
  });
});
