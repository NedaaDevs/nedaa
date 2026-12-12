jest.mock("expo-sqlite/kv-store", () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(async () => null),
    setItem: jest.fn(async () => {}),
    removeItem: jest.fn(async () => {}),
  },
}));

/* eslint-disable import/first -- imports must follow jest.mock hoisting */
import { AUDIO_NORMAL_RATE } from "@/constants/AudioEngine";
import { AppLocale } from "@/enums/app";
import i18n from "@/localization/i18n";
import { formatPlaybackSpeed, playbackSpeedValue } from "@/utils/playbackSpeed";
/* eslint-enable import/first */

const t = i18n.t.bind(i18n);

describe("playbackSpeedValue", () => {
  afterEach(async () => {
    await i18n.changeLanguage(AppLocale.EN);
  });

  it("says Normal at the normal speed, in English and Arabic", async () => {
    expect(playbackSpeedValue(AUDIO_NORMAL_RATE, t)).toBe("Normal");

    await i18n.changeLanguage(AppLocale.AR);
    expect(playbackSpeedValue(AUDIO_NORMAL_RATE, t)).toBe("عادية");
  });

  it("writes any other speed as its number", async () => {
    expect(playbackSpeedValue(1.25, t)).toBe(formatPlaybackSpeed(1.25, t));
    expect(playbackSpeedValue(0.75, t)).toBe("0.75×");

    await i18n.changeLanguage(AppLocale.AR);
    expect(playbackSpeedValue(1.5, t)).toBe(formatPlaybackSpeed(1.5, t));
  });
});
