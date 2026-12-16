import * as Notifications from "expo-notifications";
import { Platform } from "react-native";

import { NOTIFICATION_CHANNEL_ID, SYSTEM_SOUND } from "@/constants/Notification";
import { QADA_REMINDER_TYPE } from "@/constants/Qada";
import type { QadaSoundKey } from "@/constants/sounds";
import { AppLocale } from "@/enums/app";
import i18n from "@/localization/i18n";
import { usePreferencesStore } from "@/stores/preferences";
import { CROWDIN_LOCALES } from "@/test-helpers/locales";
import {
  buildNotificationContent,
  setupQadaNotificationChannel,
} from "@/utils/qadaNotificationScheduler";

jest.mock("expo-notifications", () => ({
  AndroidImportance: { HIGH: 4 },
  getNotificationChannelsAsync: jest.fn(),
  deleteNotificationChannelAsync: jest.fn(),
  setNotificationChannelAsync: jest.fn(),
}));
jest.mock("@/utils/notifications", () => ({
  scheduleNotification: jest.fn(),
  scheduleRecurringNotification: jest.fn(),
}));
jest.mock("@/utils/customSoundManager", () => ({ createChannelWithCustomSound: jest.fn() }));
jest.mock("@/stores/location", () => ({ __esModule: true, default: { getState: jest.fn() } }));
jest.mock("@/stores/app", () => ({ useAppStore: { getState: jest.fn() } }));

type Channel = { id?: string };

const channels = Notifications.getNotificationChannelsAsync as unknown as jest.Mock<
  Promise<Channel[]>
>;
const deleted = Notifications.deleteNotificationChannelAsync as jest.Mock;
const created = Notifications.setNotificationChannelAsync as jest.Mock;

const SOUND: QadaSoundKey = "tasbih";

describe("qada notification channel", () => {
  beforeEach(() => {
    jest.replaceProperty(Platform, "OS", "android");
    channels.mockResolvedValue([]);
  });

  it("leaves the sound key out of the device-sound channel", async () => {
    created.mockClear();
    const id = await setupQadaNotificationChannel(SYSTEM_SOUND, [], true);

    const [[, options]] = created.mock.calls.filter(([channelId]) => channelId === id);
    expect(options).not.toHaveProperty("sound");
  });

  // A channel's sound and vibration are fixed, so each change makes a new id.
  it("deletes the qada channels a previous sound or vibration made", async () => {
    const stale = await setupQadaNotificationChannel(SOUND, [], false);
    const staleDefault = await setupQadaNotificationChannel(SYSTEM_SOUND, [], true);
    channels.mockResolvedValue([{ id: stale }, { id: staleDefault }]);
    deleted.mockClear();

    const current = await setupQadaNotificationChannel(SOUND, [], true);

    expect(deleted).toHaveBeenCalledWith(stale);
    expect(deleted).toHaveBeenCalledWith(staleDefault);
    expect(deleted).not.toHaveBeenCalledWith(current);
  });

  it("leaves every other channel alone", async () => {
    const current = await setupQadaNotificationChannel(SOUND, [], true);
    channels.mockResolvedValue([
      { id: NOTIFICATION_CHANNEL_ID.OPEN_APP_REMINDER },
      { id: current },
    ]);
    deleted.mockClear();

    await setupQadaNotificationChannel(SOUND, [], true);

    expect(deleted).not.toHaveBeenCalled();
  });
});

describe("qada notification content", () => {
  const arabic = i18n.getFixedT(AppLocale.AR);

  beforeAll(() => usePreferencesStore.setState({ useWesternNumerals: true }));

  // Each number picks its own plural form; one switch for both misreads the days.
  it("counts the days to Ramadan and the fasts owed separately", () => {
    const { body } = buildNotificationContent(1, false, arabic, QADA_REMINDER_TYPE.RAMADAN, 10);

    expect(body).toBe("بقي 10 أيام على رمضان. عليك يوم واحد من صيام القضاء.");
  });

  it("titles a private notification with the app's name", () => {
    expect(buildNotificationContent(3, true, arabic, QADA_REMINDER_TYPE.CUSTOM).title).toBe(
      i18n.t("brand.name", { lng: AppLocale.AR })
    );
  });

  // A custom date's reminder states the count and asks for nothing.
  it.each([
    [1, "You have 1 missed fast to make up.", "عليك يوم واحد من صيام القضاء."],
    [2, "You have 2 missed fasts to make up.", "عليك يومان من صيام القضاء."],
    [3, "You have 3 missed fasts to make up.", "عليك 3 أيام من صيام القضاء."],
    [11, "You have 11 missed fasts to make up.", "عليك 11 يومًا من صيام القضاء."],
    [100, "You have 100 missed fasts to make up.", "عليك 100 يوم من صيام القضاء."],
  ])("says only how many fasts are owed, for %i", (count, english, arabicBody) => {
    const bodyIn = (locale: AppLocale) =>
      buildNotificationContent(count, false, i18n.getFixedT(locale), QADA_REMINDER_TYPE.CUSTOM)
        .body;

    expect(bodyIn(AppLocale.EN)).toBe(english);
    expect(bodyIn(AppLocale.AR)).toBe(arabicBody);
  });

  it.each(CROWDIN_LOCALES)("says the fasts owed in %s, not in English", (locale) => {
    const { body } = buildNotificationContent(
      3,
      false,
      i18n.getFixedT(locale),
      QADA_REMINDER_TYPE.CUSTOM
    );

    const key = "notification.qada.fastsOwed";
    expect(body).toBe(i18n.t(key, { count: 3, lng: locale, fallbackLng: [] }));
    expect(body).not.toBe(i18n.t(key, { count: 3, lng: AppLocale.EN }));
  });

  it.each([QADA_REMINDER_TYPE.CUSTOM, QADA_REMINDER_TYPE.RAMADAN])(
    "keeps the count out of a private %s body",
    (type) => {
      for (const locale of Object.values(AppLocale)) {
        const bodyFor = (count: number) =>
          buildNotificationContent(count, true, i18n.getFixedT(locale), type, 10).body;

        expect(bodyFor(37)).not.toMatch(/\p{Nd}/u);
        expect(bodyFor(37)).toBe(bodyFor(1));
      }
    }
  );

  // With no days to count down, the Ramadan sentence is left out, not guessed.
  it.each([0, undefined])("says only the fasts owed when Ramadan is %s days away", (days) => {
    const english = i18n.getFixedT(AppLocale.EN);
    const content = buildNotificationContent(3, false, english, QADA_REMINDER_TYPE.RAMADAN, days);

    expect(content).toEqual({
      title: "Qada Reminder",
      body: "You have 3 missed fasts to make up.",
    });
  });
});
