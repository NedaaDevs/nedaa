import { fireEvent, screen } from "@testing-library/react-native";

import VolumeSlider from "@/components/alarm/VolumeSlider";
import { A11Y_ACTION } from "@/constants/Accessibility";
import { ALARM_TYPE } from "@/constants/Alarm";
import i18n from "@/localization/i18n";
import { loadRawSettings, loadSavedSettings } from "@/test-helpers/alarmSettings";
import { renderWithTheme } from "@/test-helpers/theme";
import { ALARM_VOLUME_STEPS } from "@/types/alarm";

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("@/hooks/useHaptic", () => ({ useHaptic: () => jest.fn() }));

const slider = () => screen.getByRole("adjustable", { name: i18n.t("alarm.settings.volume") });
const step = (actionName: string) =>
  fireEvent(slider(), "accessibilityAction", { nativeEvent: { actionName } });

describe("VolumeSlider", () => {
  it("speaks the chosen level", async () => {
    await renderWithTheme(<VolumeSlider value={0.75} onChange={jest.fn()} />);

    expect(slider()).toHaveProp("accessibilityValue", expect.objectContaining({ text: "75%" }));
  });

  it("writes the next level up and down", async () => {
    const onChange = jest.fn();
    await renderWithTheme(<VolumeSlider value={0.5} onChange={onChange} />);

    await step(A11Y_ACTION.INCREMENT);
    await step(A11Y_ACTION.DECREMENT);

    expect(onChange.mock.calls).toEqual([[0.75], [0.25]]);
  });

  // The store lifts a saved level below its floor, so no step may sit below it.
  it.each(ALARM_VOLUME_STEPS)("shows a saved level of %s after a load", async (level) => {
    const { volume } = await loadSavedSettings(ALARM_TYPE.FAJR, { volume: level });
    await renderWithTheme(<VolumeSlider value={volume} onChange={jest.fn()} />);

    expect(volume).toBe(level);
    expect(slider()).toHaveProp(
      "accessibilityValue",
      expect.objectContaining({ text: `${Math.round(level * 100)}%` })
    );
  });

  // A level off the steps shows its nearest; the store keeps it until a move.
  it("shows a saved level off the steps at its nearest, writing nothing", async () => {
    const onChange = jest.fn();
    const { volume } = await loadRawSettings(ALARM_TYPE.FAJR, { volume: 0.6 });
    await renderWithTheme(<VolumeSlider value={volume} onChange={onChange} />);

    expect(volume).toBe(0.6);
    expect(slider()).toHaveProp("accessibilityValue", expect.objectContaining({ text: "50%" }));
    expect(onChange).not.toHaveBeenCalled();
  });
});
