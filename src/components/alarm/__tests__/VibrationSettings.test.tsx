import { screen, userEvent, within } from "@testing-library/react-native";

import VibrationSettings from "@/components/alarm/VibrationSettings";
import { ALARM_TYPE, VIBRATION_PATTERN } from "@/constants/Alarm";
import i18n from "@/localization/i18n";
import { loadSavedSettings } from "@/test-helpers/alarmSettings";
import { renderWithTheme } from "@/test-helpers/theme";
import { DEFAULT_VIBRATION_CONFIG, type VibrationConfig } from "@/types/alarm";

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("@/hooks/useHaptic", () => ({ useHaptic: () => jest.fn() }));

const t = i18n.t.bind(i18n);
const PATTERN = t("alarm.settings.pattern");
const PATTERNS = Object.values(VIBRATION_PATTERN);

const renderVibration = (value: VibrationConfig, onChange = jest.fn()) =>
  renderWithTheme(<VibrationSettings value={value} onChange={onChange} />);

const patterns = () => within(screen.getByLabelText(PATTERN));

describe("VibrationSettings", () => {
  it("reads as one switch row that names its pattern", async () => {
    await renderVibration(DEFAULT_VIBRATION_CONFIG);

    const row = screen.getByRole("switch", { checked: true });
    expect(row.props.accessibilityLabel).toContain(t("alarm.settings.vibration"));
    expect(row.props.accessibilityLabel).toContain(t("alarm.vibration.default"));
  });

  it("offers every pattern the alarm plays", async () => {
    await renderVibration(DEFAULT_VIBRATION_CONFIG);

    expect(patterns().getAllByRole("radio")).toHaveLength(PATTERNS.length);
  });

  it("writes a pressed pattern as the same store value", async () => {
    const onChange = jest.fn();
    await renderVibration(DEFAULT_VIBRATION_CONFIG, onChange);

    await userEvent.press(patterns().getByRole("radio", { name: t("alarm.vibration.gentle") }));

    expect(onChange).toHaveBeenCalledWith({
      ...DEFAULT_VIBRATION_CONFIG,
      pattern: VIBRATION_PATTERN.GENTLE,
    });
  });

  it("turns vibration off and keeps its pattern", async () => {
    const onChange = jest.fn();
    await renderVibration(DEFAULT_VIBRATION_CONFIG, onChange);

    await userEvent.press(screen.getByRole("switch"));

    expect(onChange).toHaveBeenCalledWith({ ...DEFAULT_VIBRATION_CONFIG, enabled: false });
  });

  it.each(PATTERNS)("marks a loaded %s pattern", async (pattern) => {
    const { vibration } = await loadSavedSettings(ALARM_TYPE.FAJR, {
      vibration: { enabled: true, pattern },
    });
    await renderVibration(vibration);

    expect(patterns().getByRole("radio", { selected: true })).toBe(
      patterns().getByRole("radio", { name: t(`alarm.vibration.${pattern}`) })
    );
  });
});
