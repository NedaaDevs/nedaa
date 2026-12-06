import { act } from "@testing-library/react-native";

import { AppLocale } from "@/enums/app";
import i18n from "@/localization/i18n";
import { usePreferencesStore } from "@/stores/preferences";
import { formatPlaybackTime, spokenPlaybackTime } from "@/utils/playbackTime";

const t = i18n.t.bind(i18n);
const show = (seconds: number) => [formatPlaybackTime(seconds), spokenPlaybackTime(seconds, t)];

beforeAll(() => usePreferencesStore.setState({ useWesternNumerals: true }));
afterEach(async () => {
  await act(() => i18n.changeLanguage(AppLocale.EN));
});

describe("a playback position, shown and spoken", () => {
  it.each([
    [0, "0:00", "0 seconds"],
    [1, "0:01", "1 second"],
    [40, "0:40", "40 seconds"],
    [60, "1:00", "1 minute"],
    [61, "1:01", "1 minute 1 second"],
    [760, "12:40", "12 minutes 40 seconds"],
    [760.9, "12:40", "12 minutes 40 seconds"],
    [-5, "0:00", "0 seconds"],
  ])("reads %s s as %s and says %s", (seconds, shown, spoken) => {
    expect(show(seconds)).toEqual([shown, spoken]);
  });

  it.each([
    [1, "0:01", "الثانية 1"],
    [2, "0:02", "الثانية 2"],
    [40, "0:40", "الثانية 40"],
    [120, "2:00", "الدقيقة 2"],
    [660, "11:00", "الدقيقة 11"],
    [760, "12:40", "الدقيقة 12 والثانية 40"],
  ])("reads %s s in Arabic as %s and says %s", async (seconds, shown, spoken) => {
    await act(() => i18n.changeLanguage(AppLocale.AR));
    expect(show(seconds)).toEqual([shown, spoken]);
  });
});
