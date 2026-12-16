import { fireEvent, screen, userEvent } from "@testing-library/react-native";

import ClassicReaderRow, {
  ClassicReaderSection,
} from "@/components/quran/engine/settings/ClassicReaderRow";
import { DownloadStatus, MushafVersion } from "@/enums/quran";
import { useQuranChromeColors } from "@/hooks/useQuranChromeColors";
import i18n from "@/localization/i18n";
import { useQuranStore } from "@/stores/quran";
import { useQuranReaderStore } from "@/stores/quranReader";
import { fourStepSwitch } from "@/test-helpers/fourStepSwitch";
import { renderWithTheme } from "@/test-helpers/theme";

jest.mock(
  "@/constants/Onboarding",
  () => jest.requireActual("@/test-helpers/fourStepSwitch").onboardingConstants
);

const mockCanRun = { value: true };
jest.mock("@/services/quran-engine/engineSupport", () => ({
  canRunEngine: () => mockCanRun.value,
}));

// The major this phone started on; null when the record is missing.
const mockStart: { major: number | null } = { major: 2 };
jest.mock("@/services/firstVersion", () => ({ getStartMajor: () => mockStart.major }));

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("@/hooks/useHaptic", () => jest.requireActual("@/test-helpers/hapticMock"));

const t = i18n.t.bind(i18n);
const label = () => t("quran.settings.classicReader");
const engineOn = () => useQuranReaderStore.getState().engineEnabled;

const OldSheetSection = ({ onClose = jest.fn() }: { onClose?: () => void }) => (
  <ClassicReaderSection chrome={useQuranChromeColors()} onClose={onClose} />
);

beforeEach(() => {
  fourStepSwitch.on = false;
  mockCanRun.value = true;
  mockStart.major = 2;
  useQuranStore.setState({ versionDownloads: {}, currentVersion: MushafVersion.V1 });
});

describe("ClassicReaderRow", () => {
  it("turns the new reader off from its settings and closes the sheet", async () => {
    useQuranReaderStore.setState({ engineEnabled: true });
    const onClose = jest.fn();
    await renderWithTheme(<ClassicReaderRow onClose={onClose} />);
    const row = screen.getByRole("switch", { name: new RegExp(label()) });
    expect(row).toHaveProp("accessibilityState", expect.objectContaining({ checked: false }));
    expect(screen.getByText(t("quran.settings.classicReaderSummary"))).toBeTruthy();
    await userEvent.press(row);
    expect(engineOn()).toBe(false);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("leads back to the new reader from the Classic reader's settings", async () => {
    useQuranReaderStore.setState({ engineEnabled: false });
    await renderWithTheme(<OldSheetSection />);
    const toggle = screen.getByRole("switch", { name: label() });
    expect(toggle).toHaveProp("value", true);
    // The native switch reports a flip, not a press.
    await fireEvent(toggle, "valueChange", false);
    expect(engineOn()).toBe(true);
  });

  it("closes the Classic reader's sheet as it leads back", async () => {
    useQuranReaderStore.setState({ engineEnabled: false });
    const onClose = jest.fn();
    await renderWithTheme(<OldSheetSection onClose={onClose} />);
    await fireEvent(screen.getByRole("switch", { name: label() }), "valueChange", false);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  // The edition's pages stand in until the new reader's are installed.
  it("is not offered over the edition's pages in the new reader", async () => {
    useQuranReaderStore.setState({ engineEnabled: true });
    useQuranStore.setState({
      versionDownloads: { [MushafVersion.V1]: { status: DownloadStatus.COMPLETE, progress: null } },
    });
    await renderWithTheme(<ClassicReaderRow onClose={jest.fn()} />);
    expect(screen.queryByRole("switch", { name: new RegExp(label()) })).toBeNull();
  });

  // Onboarding says the reader can be switched at any time, so also now.
  it("is offered while the new pages are still owed, and drops them", async () => {
    fourStepSwitch.on = true;
    useQuranReaderStore.setState({ engineEnabled: true, enginePagesDue: true });
    useQuranStore.setState({
      versionDownloads: { [MushafVersion.V1]: { status: DownloadStatus.COMPLETE, progress: null } },
    });
    const onClose = jest.fn();
    await renderWithTheme(<ClassicReaderRow onClose={onClose} />);
    await userEvent.press(screen.getByRole("switch", { name: new RegExp(label()) }));

    expect(useQuranReaderStore.getState()).toMatchObject({
      engineEnabled: false,
      enginePagesDue: false,
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("is not offered where the phone cannot run the new reader", async () => {
    mockCanRun.value = false;
    useQuranReaderStore.setState({ engineEnabled: false });
    await renderWithTheme(
      <>
        <ClassicReaderRow onClose={jest.fn()} />
        <OldSheetSection />
      </>
    );
    expect(screen.queryByRole("switch")).toBeNull();
  });

  it.each([
    ["started on 2", 2, true],
    ["started on 3", 3, false],
    ["has no known start", null, true],
  ])("in the new reader, someone who %s is offered Classic: %s", async (_, major, offered) => {
    mockStart.major = major;
    useQuranReaderStore.setState({ engineEnabled: true });
    await renderWithTheme(<ClassicReaderRow onClose={jest.fn()} />);
    const row = screen.queryByRole("switch", { name: new RegExp(label()) });
    expect(row !== null).toBe(offered);
  });

  it("stays in the new reader's sheet while Classic is on, whatever the start", async () => {
    mockStart.major = 3;
    useQuranReaderStore.setState({ engineEnabled: false });
    await renderWithTheme(<ClassicReaderRow onClose={jest.fn()} />);
    expect(screen.getByRole("switch", { name: new RegExp(label()) })).toBeOnTheScreen();
  });

  it("keeps the way back for someone who started on 3 and reads in Classic", async () => {
    mockStart.major = 3;
    useQuranReaderStore.setState({ engineEnabled: false });
    await renderWithTheme(<OldSheetSection />);
    await fireEvent(screen.getByRole("switch", { name: label() }), "valueChange", false);
    expect(engineOn()).toBe(true);
  });
});
