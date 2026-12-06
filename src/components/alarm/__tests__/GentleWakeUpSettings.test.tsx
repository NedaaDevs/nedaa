import { screen, userEvent, within } from "@testing-library/react-native";

import GentleWakeUpSettings from "@/components/alarm/GentleWakeUpSettings";
import { ALARM_TYPE } from "@/constants/Alarm";
import i18n from "@/localization/i18n";
import { loadSavedSettings } from "@/test-helpers/alarmSettings";
import { renderWithTheme } from "@/test-helpers/theme";
import {
  DEFAULT_GENTLE_WAKEUP_CONFIG,
  GENTLE_WAKEUP_DURATIONS,
  type GentleWakeUpConfig,
} from "@/types/alarm";

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("@/hooks/useHaptic", () => ({ useHaptic: () => jest.fn() }));

const t = i18n.t.bind(i18n);
const ON: GentleWakeUpConfig = { ...DEFAULT_GENTLE_WAKEUP_CONFIG, enabled: true };
const minutes = (count: number) => t("common.minute", { count });

const renderGentle = (value: GentleWakeUpConfig, onChange = jest.fn()) =>
  renderWithTheme(<GentleWakeUpSettings value={value} onChange={onChange} />);

const lengths = () => within(screen.getByLabelText(t("alarm.settings.duration")));

describe("GentleWakeUpSettings", () => {
  it("reads as one switch row that says what it does while off", async () => {
    await renderGentle(DEFAULT_GENTLE_WAKEUP_CONFIG);

    const row = screen.getByRole("switch", { checked: false });
    expect(row.props.accessibilityLabel).toContain(t("alarm.settings.gentleWakeUp"));
    expect(row.props.accessibilityLabel).toContain(t("alarm.settings.gentleWakeUpDescription"));
  });

  it("names its length while on", async () => {
    await renderGentle(ON);

    expect(screen.getByRole("switch").props.accessibilityLabel).toContain(minutes(3));
  });

  it("turns on and keeps its length", async () => {
    const onChange = jest.fn();
    await renderGentle(DEFAULT_GENTLE_WAKEUP_CONFIG, onChange);

    await userEvent.press(screen.getByRole("switch"));

    expect(onChange).toHaveBeenCalledWith(ON);
  });

  it("writes a pressed length as the same store value", async () => {
    const onChange = jest.fn();
    await renderGentle(ON, onChange);

    await userEvent.press(lengths().getByRole("radio", { name: minutes(5) }));

    expect(onChange).toHaveBeenCalledWith({ ...ON, durationMinutes: 5 });
  });

  it.each(GENTLE_WAKEUP_DURATIONS)("marks a loaded %s-minute length", async (durationMinutes) => {
    const { gentleWakeUp } = await loadSavedSettings(ALARM_TYPE.FAJR, {
      gentleWakeUp: { enabled: true, durationMinutes },
    });
    await renderGentle(gentleWakeUp);

    expect(lengths().getAllByRole("radio")).toHaveLength(GENTLE_WAKEUP_DURATIONS.length);
    expect(lengths().getByRole("radio", { selected: true })).toBe(
      lengths().getByRole("radio", { name: minutes(durationMinutes) })
    );
  });
});
