import { act, screen, userEvent, within } from "@testing-library/react-native";

import SnoozeSettings from "@/components/alarm/SnoozeSettings";
import { ALARM_TYPE } from "@/constants/Alarm";
import { AppLocale } from "@/enums/app";
import i18n from "@/localization/i18n";
import { usePreferencesStore } from "@/stores/preferences";
import { loadRawSettings, loadSavedSettings } from "@/test-helpers/alarmSettings";
import { renderWithTheme } from "@/test-helpers/theme";
import {
  DEFAULT_SNOOZE_CONFIG,
  SNOOZE_DURATIONS,
  SNOOZE_MAX_COUNTS,
  type SnoozeConfig,
  type SnoozeMaxCount,
} from "@/types/alarm";

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("@/hooks/useHaptic", () => ({ useHaptic: () => jest.fn() }));

const t = i18n.t.bind(i18n);
const DURATION = t("alarm.settings.snoozeDuration");
const COUNT = t("alarm.settings.maxSnoozes");

const renderSnooze = (value: SnoozeConfig, onChange = jest.fn()) =>
  renderWithTheme(<SnoozeSettings value={value} onChange={onChange} />);

const group = (name: string) => screen.getByLabelText(name);
const chosen = (name: string) => within(group(name)).getByRole("radio", { selected: true });

describe("SnoozeSettings", () => {
  it("reads as one switch row that names its length and count", async () => {
    await renderSnooze(DEFAULT_SNOOZE_CONFIG);

    const row = screen.getByRole("switch", { checked: true });
    expect(row.props.accessibilityLabel).toContain(t("alarm.settings.snooze"));
    expect(row.props.accessibilityLabel).toContain(
      t("alarm.editor.snoozeSummary", {
        duration: t("common.minute", { count: 5 }),
        count: 3,
      })
    );
  });

  describe("in Arabic", () => {
    beforeAll(() => usePreferencesStore.setState({ useWesternNumerals: true }));
    afterEach(async () => {
      await act(() => i18n.changeLanguage(AppLocale.EN));
    });

    // The count picks the whole caption's form; no count phrase is slotted into it.
    it.each<[SnoozeMaxCount, string]>([
      [1, "5 دقائق · مرة واحدة"],
      [2, "5 دقائق · مرتان"],
      [3, "5 دقائق · 3 مرات"],
    ])("captions %i snoozes as a whole phrase", async (maxCount, caption) => {
      await act(() => i18n.changeLanguage(AppLocale.AR));
      await renderSnooze({ ...DEFAULT_SNOOZE_CONFIG, durationMinutes: 5, maxCount });

      expect(screen.getByText(caption)).toBeOnTheScreen();
    });
  });

  it("offers every length and count the ringing screen reads", async () => {
    await renderSnooze(DEFAULT_SNOOZE_CONFIG);

    expect(within(group(DURATION)).getAllByRole("radio")).toHaveLength(SNOOZE_DURATIONS.length);
    expect(within(group(COUNT)).getAllByRole("radio")).toHaveLength(SNOOZE_MAX_COUNTS.length);
  });

  it("writes a pressed length as the same store value", async () => {
    const onChange = jest.fn();
    await renderSnooze(DEFAULT_SNOOZE_CONFIG, onChange);

    await userEvent.press(
      within(group(DURATION)).getByRole("radio", { name: t("common.minute", { count: 10 }) })
    );

    expect(onChange).toHaveBeenCalledWith({ ...DEFAULT_SNOOZE_CONFIG, durationMinutes: 10 });
  });

  it("writes a pressed count as the same store value", async () => {
    const onChange = jest.fn();
    await renderSnooze(DEFAULT_SNOOZE_CONFIG, onChange);

    await userEvent.press(
      within(group(COUNT)).getByRole("radio", {
        name: t("alarm.editor.snoozeTimes", { count: 1 }),
      })
    );

    expect(onChange).toHaveBeenCalledWith({ ...DEFAULT_SNOOZE_CONFIG, maxCount: 1 });
  });

  it("turns snooze off and keeps its length and count", async () => {
    const onChange = jest.fn();
    await renderSnooze(DEFAULT_SNOOZE_CONFIG, onChange);

    await userEvent.press(screen.getByRole("switch"));

    expect(onChange).toHaveBeenCalledWith({ ...DEFAULT_SNOOZE_CONFIG, enabled: false });
  });

  it.each(
    SNOOZE_DURATIONS.flatMap((durationMinutes) =>
      SNOOZE_MAX_COUNTS.map((maxCount) => ({ durationMinutes, maxCount }))
    )
  )(
    "marks a loaded $durationMinutes-minute snooze, $maxCount times",
    async ({ durationMinutes, maxCount }) => {
      const { snooze } = await loadSavedSettings(ALARM_TYPE.FAJR, {
        snooze: { enabled: true, durationMinutes, maxCount },
      });
      await renderSnooze(snooze);

      expect(chosen(DURATION)).toBe(
        within(group(DURATION)).getByRole("radio", {
          name: t("common.minute", { count: durationMinutes }),
        })
      );
      expect(chosen(COUNT)).toBe(
        within(group(COUNT)).getByRole("radio", {
          name: t("alarm.editor.snoozeTimes", { count: maxCount }),
        })
      );
    }
  );

  // A value off the choices shows its nearest; the store keeps it until a press.
  it("shows a saved length off the choices at its nearest, writing nothing", async () => {
    const onChange = jest.fn();
    const { snooze } = await loadRawSettings(ALARM_TYPE.FAJR, {
      snooze: { enabled: true, durationMinutes: 15, maxCount: 5 },
    });
    await renderSnooze(snooze, onChange);

    expect(snooze).toMatchObject({ durationMinutes: 15, maxCount: 5 });
    expect(chosen(DURATION)).toHaveProp("accessibilityLabel", t("common.minute", { count: 10 }));
    expect(chosen(COUNT)).toHaveProp(
      "accessibilityLabel",
      t("alarm.editor.snoozeTimes", { count: 3 })
    );
    expect(onChange).not.toHaveBeenCalled();
  });

  it.each([
    [DURATION, t("common.minute", { count: 10 }), { durationMinutes: 10 }],
    [COUNT, t("alarm.editor.snoozeTimes", { count: 3 }), { maxCount: 3 }],
  ])(
    "writes the shown %s when pressed over a saved value off the choices",
    async (name, shown, written) => {
      const onChange = jest.fn();
      const { snooze } = await loadRawSettings(ALARM_TYPE.FAJR, {
        snooze: { enabled: true, durationMinutes: 15, maxCount: 5 },
      });
      await renderSnooze(snooze, onChange);

      await userEvent.press(within(group(name)).getByRole("radio", { name: shown }));

      expect(onChange).toHaveBeenCalledWith({ ...snooze, ...written });
    }
  );

  it("writes nothing when an already saved choice is pressed", async () => {
    const onChange = jest.fn();
    await renderSnooze(DEFAULT_SNOOZE_CONFIG, onChange);

    await userEvent.press(chosen(DURATION));
    await userEvent.press(chosen(COUNT));

    expect(onChange).not.toHaveBeenCalled();
  });
});
