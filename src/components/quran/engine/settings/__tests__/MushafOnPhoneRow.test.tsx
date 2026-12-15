import { screen, userEvent } from "@testing-library/react-native";

import MushafOnPhoneRow from "@/components/quran/engine/settings/MushafOnPhoneRow";
import { DownloadStatus } from "@/enums/quran";
import i18n from "@/localization/i18n";
import { renderWithTheme } from "@/test-helpers/theme";

const t = i18n.t.bind(i18n);
const MB40 = 40 * 1024 * 1024;

const controls = (overrides: Record<string, unknown> = {}) => ({
  status: DownloadStatus.IDLE,
  progress: 0,
  sizeBytes: MB40,
  spendsMobileData: false,
  offline: false,
  resumesOnline: true,
  download: jest.fn(),
  pause: jest.fn(),
  remove: jest.fn(),
  ...overrides,
});

const renderRow = (props = controls()) => renderWithTheme(<MushafOnPhoneRow {...props} />);

describe("MushafOnPhoneRow", () => {
  it("names the size on the download button and warns on mobile data", async () => {
    const props = controls({ spendsMobileData: true });
    await renderRow(props);
    const label = t("quran.engine.download", { size: "40 MB" });
    await userEvent.press(screen.getByRole("button", { name: label }));
    expect(props.download).toHaveBeenCalledTimes(1);
    expect(screen.getByText(t("quran.download.cellularWarning", { size: "40 MB" }))).toBeTruthy();
  });

  it("names its progress bar for the row, with how far it has come", async () => {
    await renderRow(controls({ status: DownloadStatus.DOWNLOADING, progress: 0.5 }));
    expect(screen.getByRole("progressbar", { name: t("quran.engine.onPhone") })).toHaveProp(
      "accessibilityValue",
      { min: 0, max: 100, now: 50 }
    );
  });

  it("pauses a running download and resumes a paused one", async () => {
    const running = controls({ status: DownloadStatus.DOWNLOADING, progress: 0.5 });
    await renderRow(running);
    expect(
      screen.getByText(t("quran.download.sizeProgress", { downloaded: "20", total: "40" }))
    ).toBeTruthy();
    await userEvent.press(screen.getByRole("button", { name: t("quran.download.pause") }));
    expect(running.pause).toHaveBeenCalledTimes(1);

    const paused = controls({ status: DownloadStatus.PAUSED });
    await renderRow(paused);
    expect(screen.getByText(t("quran.download.paused"))).toBeTruthy();
    await userEvent.press(screen.getByRole("button", { name: t("quran.download.resume") }));
    expect(paused.download).toHaveBeenCalledTimes(1);
  });

  it("offers a retry after a failure and says the place is kept", async () => {
    const failed = controls({ status: DownloadStatus.ERROR });
    await renderRow(failed);
    expect(screen.getByText(t("quran.engine.failed"))).toBeTruthy();
    await userEvent.press(screen.getByRole("button", { name: t("quran.download.retry") }));
    expect(failed.download).toHaveBeenCalledTimes(1);
  });

  it("shows the saved size and deletes the pages", async () => {
    const done = controls({ status: DownloadStatus.COMPLETE });
    await renderRow(done);
    expect(screen.getByText(t("quran.engine.saved", { size: "40 MB" }))).toBeTruthy();
    await userEvent.press(screen.getByRole("button", { name: t("common.delete") }));
    expect(done.remove).toHaveBeenCalledTimes(1);
  });

  it("says the download carries on once back online", async () => {
    await renderRow(controls({ offline: true }));
    expect(screen.getByText(t("quran.engine.offline"))).toBeTruthy();
  });

  it.each([DownloadStatus.IDLE, DownloadStatus.ERROR])(
    "asks for a connection offline before anything is on the phone (%s)",
    async (status) => {
      await renderRow(controls({ status, offline: true, resumesOnline: false }));
      expect(screen.getByText(t("quran.engine.needsConnection"))).toBeTruthy();
    }
  );

  it("asks for no connection while online", async () => {
    await renderRow(controls({ resumesOnline: false }));
    expect(screen.queryByText(t("quran.engine.needsConnection"))).toBeNull();
  });

  it("promises nothing offline when the download waits for the reader", async () => {
    const held = { status: DownloadStatus.PAUSED, offline: true, resumesOnline: false };
    await renderRow(controls(held));
    expect(screen.queryByText(t("quran.engine.offline"))).toBeNull();
  });
});
