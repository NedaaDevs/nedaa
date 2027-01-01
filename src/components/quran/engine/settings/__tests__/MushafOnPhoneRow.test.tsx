import { screen, userEvent, within } from "@testing-library/react-native";
import { AccessibilityInfo } from "react-native";

import MushafOnPhoneRow, {
  SAVED_ROW_TEST_ID,
} from "@/components/quran/engine/settings/MushafOnPhoneRow";
import { DownloadStatus } from "@/enums/quran";
import i18n from "@/localization/i18n";
import { renderWithTheme } from "@/test-helpers/theme";
import { formatFileSizeLocale } from "@/utils/number";

const t = i18n.t.bind(i18n);
const MB40 = 40 * 1024 * 1024;

const controls = (overrides: Record<string, unknown> = {}) => ({
  status: DownloadStatus.IDLE,
  progress: 0,
  sizeBytes: MB40,
  savedBytes: MB40,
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
  // Saved pages show their size on the phone; the source's size can be missing.
  it("names the saved pages' size from the phone, with no network", async () => {
    await renderRow(
      controls({ status: DownloadStatus.COMPLETE, sizeBytes: null, savedBytes: MB40 })
    );
    const size = formatFileSizeLocale(MB40, t);
    expect(screen.getByText(t("quran.engine.saved", { size }))).toBeOnTheScreen();
  });

  // Alone on its line, Delete reads as a heading over the editions below.
  it("puts the pages' Delete on the line that says they are saved", async () => {
    await renderRow(controls({ status: DownloadStatus.COMPLETE }));
    const row = within(screen.getByTestId(SAVED_ROW_TEST_ID));
    const size = formatFileSizeLocale(MB40, t);
    expect(row.getByText(t("quran.engine.saved", { size }))).toBeOnTheScreen();
    expect(row.getByRole("button", { name: t("common.delete") })).toBeOnTheScreen();
  });

  it("says the pages are saved, with no dot, when no size is known", async () => {
    await renderRow(controls({ status: DownloadStatus.COMPLETE, savedBytes: null }));
    expect(screen.getByText(t("quran.engine.savedPages"))).toBeOnTheScreen();
  });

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

  it("shows the saved size and deletes the pages once asked twice", async () => {
    const done = controls({ status: DownloadStatus.COMPLETE });
    await renderRow(done);
    expect(screen.getByText(t("quran.engine.saved", { size: "40 MB" }))).toBeTruthy();
    const ask = t("quran.settings.deleteMessage", { name: t("quran.engine.onPhone") });
    expect(screen.queryByText(ask)).toBeNull();

    await userEvent.press(screen.getByRole("button", { name: t("common.delete") }));
    expect(done.remove).not.toHaveBeenCalled();
    expect(screen.getByText(ask)).toBeTruthy();

    await userEvent.press(screen.getByRole("button", { name: t("common.delete") }));
    expect(done.remove).toHaveBeenCalledTimes(1);
  });

  it("keeps the pages when the delete is cancelled", async () => {
    const done = controls({ status: DownloadStatus.COMPLETE });
    await renderRow(done);
    await userEvent.press(screen.getByRole("button", { name: t("common.delete") }));
    await userEvent.press(screen.getByRole("button", { name: t("common.cancel") }));

    expect(done.remove).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: t("common.cancel") })).toBeNull();
    expect(screen.getByText(t("quran.engine.saved", { size: "40 MB" }))).toBeTruthy();
  });

  it("says the download carries on once back online", async () => {
    await renderRow(controls({ offline: true }));
    expect(screen.getByText(t("quran.engine.offline"))).toBeTruthy();
  });

  it("keeps one control in place as the download runs, stops and fails", async () => {
    await renderRow(controls({ status: DownloadStatus.DOWNLOADING }));
    const control = screen.getByRole("button", { name: t("quran.download.pause") });
    for (const [status, label] of [
      [DownloadStatus.PAUSED, "quran.download.resume"],
      [DownloadStatus.ERROR, "quran.download.retry"],
    ] as const) {
      await screen.rerender(<MushafOnPhoneRow {...controls({ status })} />);
      expect(screen.getByRole("button", { name: t(label) })).toBe(control);
    }
  });

  it.each([DownloadStatus.IDLE, DownloadStatus.ERROR, DownloadStatus.PAUSED])(
    "asks for a connection offline where a tap has to start it (%s)",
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

  describe("the reader's focus", () => {
    let focus: jest.SpyInstance;
    beforeEach(() => {
      // The preset's mock is shared across tests, so its calls are cleared.
      focus = jest.spyOn(AccessibilityInfo, "sendAccessibilityEvent").mockImplementation(() => {});
      focus.mockClear();
    });
    afterEach(() => focus.mockRestore());

    const focused = () => focus.mock.calls.map(([node]) => node.props);
    const onTitle = expect.objectContaining({ children: t("quran.engine.onPhone") });
    const ask = async () => {
      await userEvent.press(screen.getByRole("button", { name: t("common.delete") }));
    };

    it("moves to the ask's Delete as it opens", async () => {
      await renderRow(controls({ status: DownloadStatus.COMPLETE }));
      await ask();
      expect(focused()).toEqual([
        expect.objectContaining({ accessibilityLabel: t("common.delete") }),
      ]);
    });

    it.each([
      ["Cancel", "common.cancel"],
      ["Delete", "common.delete"],
    ] as const)("goes back to the row's title on %s", async (_, key) => {
      await renderRow(controls({ status: DownloadStatus.COMPLETE }));
      await ask();
      await userEvent.press(screen.getByRole("button", { name: t(key) }));
      expect(focused().at(-1)).toEqual(onTitle);
    });
  });

  it("drops the ask once the pages leave the phone", async () => {
    const done = controls({ status: DownloadStatus.COMPLETE });
    await renderRow(done);
    await userEvent.press(screen.getByRole("button", { name: t("common.delete") }));
    await screen.rerender(<MushafOnPhoneRow {...done} status={DownloadStatus.IDLE} />);
    await screen.rerender(<MushafOnPhoneRow {...done} />);

    expect(screen.queryByRole("button", { name: t("common.cancel") })).toBeNull();
    expect(screen.getByText(t("quran.engine.saved", { size: "40 MB" }))).toBeTruthy();
  });
});
