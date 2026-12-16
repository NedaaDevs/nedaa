import { screen, userEvent } from "@testing-library/react-native";
import { StyleSheet } from "react-native";
import { getTokenValue } from "tamagui";

import LibraryRow from "@/components/quran/settings/LibraryRow";
import { DownloadStatus, MushafVersion } from "@/enums/quran";
import i18n from "@/localization/i18n";
import { QuranDownload } from "@/services/quran-download";
import { renderWithTheme } from "@/test-helpers/theme";

jest.mock("@/services/quran-download", () => ({
  QuranDownload: { deleteVersion: jest.fn(), deleteDark: jest.fn(), start: jest.fn() },
}));

const t = i18n.t.bind(i18n);
const COMPLETE = { status: DownloadStatus.COMPLETE, progress: null };

describe("LibraryRow", () => {
  it("closes the Classic reader's settings once an edition is deleted", async () => {
    const onClose = jest.fn();
    await renderWithTheme(
      <LibraryRow version={MushafVersion.V2} state={COMPLETE} onClose={onClose} />
    );
    const name = t("quran.version.v2");
    await userEvent.press(
      screen.getByRole("button", { name: t("quran.settings.deleteVersion", { name }) })
    );
    await userEvent.press(screen.getByRole("button", { name: t("common.delete") }));

    expect(QuranDownload.deleteVersion).toHaveBeenCalledWith(MushafVersion.V2, {
      keepsPlace: false,
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  // Its row stays until the store drops it; one delete is asked for once.
  it("offers no second delete while the first is under way", async () => {
    const onDeleted = jest.fn();
    await renderWithTheme(
      <LibraryRow
        version={MushafVersion.V2}
        state={COMPLETE}
        onClose={jest.fn()}
        onDeleted={onDeleted}
        imagesOnly
      />
    );
    const trash = t("quran.settings.deleteVersion", { name: t("quran.version.v2") });
    await userEvent.press(screen.getByRole("button", { name: trash }));
    await userEvent.press(screen.getByRole("button", { name: t("common.delete") }));

    expect(screen.queryByRole("button", { name: trash })).toBeNull();
    expect(onDeleted).toHaveBeenCalledTimes(1);
  });

  // The images-only list lines this bin up under the edition's, drawn the same.
  it.each([
    ["the images-only list", true, 16],
    ["the Classic reader", false, 15],
  ])(
    "draws the dark pages' bin in %s inside a full touch box",
    async (_name, imagesOnly, drawn) => {
      await renderWithTheme(
        <LibraryRow
          version={MushafVersion.V4}
          state={{ ...COMPLETE, dark: COMPLETE }}
          onClose={jest.fn()}
          imagesOnly={imagesOnly}
        />
      );
      const name = t("quran.settings.deleteVersion", { name: t("quran.settings.darkMode") });
      const bin = screen.getByRole("button", { name });
      const [icon] = bin.queryAll((node) => node.props.width !== undefined);
      const { padding, margin } = StyleSheet.flatten(bin.props.style);

      expect(Number(icon.props.width)).toBe(drawn);
      expect(drawn + 2 * padding).toBe(getTokenValue("$target", "size"));
      expect(margin).toBe(-padding);
    }
  );

  it("asks before the dark pages go, as the edition does", async () => {
    const state = { ...COMPLETE, dark: COMPLETE };
    await renderWithTheme(
      <LibraryRow version={MushafVersion.V4} state={state} onClose={jest.fn()} imagesOnly />
    );
    const name = t("quran.settings.darkMode");
    await userEvent.press(
      screen.getByRole("button", { name: t("quran.settings.deleteVersion", { name }) })
    );

    expect(screen.getByText(t("quran.settings.deleteMessage", { name }))).toBeOnTheScreen();
    await userEvent.press(screen.getByRole("button", { name: t("common.delete") }));
    expect(QuranDownload.deleteDark).toHaveBeenCalledWith(MushafVersion.V4);
  });

  // Classic keeps the row and offers the download again: focus stays.
  it.each([
    ["the images-only list", true, 1],
    ["the Classic reader", false, 0],
  ])(
    "moves focus after a dark delete only where the row goes: %s",
    async (_name, imagesOnly, calls) => {
      const onDeleted = jest.fn();
      const state = { ...COMPLETE, dark: COMPLETE };
      await renderWithTheme(
        <LibraryRow
          version={MushafVersion.V4}
          state={state}
          onClose={jest.fn()}
          onDeleted={onDeleted}
          imagesOnly={imagesOnly}
        />
      );
      const name = t("quran.settings.darkMode");
      await userEvent.press(
        screen.getByRole("button", { name: t("quran.settings.deleteVersion", { name }) })
      );
      expect(onDeleted).not.toHaveBeenCalled();
      await userEvent.press(screen.getByRole("button", { name: t("common.delete") }));
      expect(onDeleted).toHaveBeenCalledTimes(calls);
    }
  );
});
