import { act, screen, userEvent } from "@testing-library/react-native";

import QuickActions from "@/components/quran/engine/sheet/QuickActions";
import SimpleActions from "@/components/quran/engine/sheet/SimpleActions";
import {
  AYAH_ACTION,
  PLAY_SCOPE,
  ayahActionTestId,
  type AyahAction,
} from "@/components/quran/engine/sheet/ayahActions";
import { ReaderView } from "@/enums/quranReader";
import i18n from "@/localization/i18n";
import { renderWithTheme } from "@/test-helpers/theme";

const t = i18n.t.bind(i18n);

const handlers = () => ({
  ready: true,
  onPlay: jest.fn(),
  onBookmark: jest.fn(),
  onCopyAyah: jest.fn(async () => true),
  onCopyWord: jest.fn(async () => true),
  onShare: jest.fn(),
});

// Each view's sheet, with a word pressed so a Copy choice could apply.
const VIEWS = {
  [ReaderView.FULL]: (h: ReturnType<typeof handlers>) => <QuickActions {...h} />,
  [ReaderView.SIMPLE]: (h: ReturnType<typeof handlers>) => (
    <SimpleActions {...h} onMore={jest.fn()} />
  ),
};

const ALL = Object.values(AYAH_ACTION);

// The actions a view's sheet draws, by the id each control carries.
const offered = () => ALL.filter((id) => screen.queryByTestId(ayahActionTestId(id)) !== null);

const press = (id: AyahAction) => userEvent.press(screen.getByTestId(ayahActionTestId(id)));

describe("the ayah actions of both views", () => {
  it("offers the same actions in the same order in each view", async () => {
    for (const draw of Object.values(VIEWS)) {
      const { unmount } = await renderWithTheme(draw(handlers()));
      expect(offered()).toEqual(ALL);
      const order = screen.getAllByTestId(/^ayah-action-/).map((el) => el.props.testID);
      expect(order).toEqual(ALL.map(ayahActionTestId));
      await act(async () => unmount());
    }
  });

  it("holds the same actions in each view until quran.db is read", async () => {
    for (const draw of Object.values(VIEWS)) {
      const { unmount } = await renderWithTheme(draw({ ...handlers(), ready: false }));
      const held = ALL.filter(
        (id) => screen.getByTestId(ayahActionTestId(id)).props.accessibilityState?.disabled
      );
      expect(held).toEqual([AYAH_ACTION.BOOKMARK, AYAH_ACTION.COPY, AYAH_ACTION.SHARE]);
      await act(async () => unmount());
    }
  });

  it("plays the ayah alone in the Full view and on from it in the Simple view", async () => {
    const scopes: (string | undefined)[] = [];
    for (const draw of Object.values(VIEWS)) {
      const h = handlers();
      const { unmount } = await renderWithTheme(draw(h));
      await press(AYAH_ACTION.PLAY);
      scopes.push(h.onPlay.mock.calls[0]?.[0]);
      await act(async () => unmount());
    }
    expect(scopes).toEqual([PLAY_SCOPE.AYAH, PLAY_SCOPE.FROM_HERE]);
  });

  it("asks ayah or word only in the Full view; the Simple view copies the ayah", async () => {
    const full = handlers();
    const { unmount } = await renderWithTheme(VIEWS[ReaderView.FULL](full));
    await press(AYAH_ACTION.COPY);
    expect(full.onCopyAyah).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: t("quran.ayahSheet.copyWord") })).toBeOnTheScreen();
    await act(async () => unmount());

    const simple = handlers();
    await renderWithTheme(VIEWS[ReaderView.SIMPLE](simple));
    await press(AYAH_ACTION.COPY);
    expect(simple.onCopyAyah).toHaveBeenCalledTimes(1);
    expect(simple.onCopyWord).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: t("quran.ayahSheet.copyWord") })).toBeNull();
  });
});
