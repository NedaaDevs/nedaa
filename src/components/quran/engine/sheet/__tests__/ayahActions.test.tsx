import { act, screen, userEvent } from "@testing-library/react-native";
import { AccessibilityInfo } from "react-native";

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
import { controlProblems } from "@/test-helpers/controls";
import { renderWithTheme } from "@/test-helpers/theme";

const t = i18n.t.bind(i18n);

const handlers = () => ({
  ready: true,
  onPlay: jest.fn(),
  onBookmark: jest.fn(),
  onCopyAyah: jest.fn(async () => true),
  onCopyWord: jest.fn(async () => true),
  onShareText: jest.fn(async () => true),
  onShareImage: jest.fn(),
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

const button = (key: string) => screen.queryByRole("button", { name: t(key) });
const expanded = (id: AyahAction) =>
  screen.getByTestId(ayahActionTestId(id)).props.accessibilityState?.expanded;

// The label of the node a focus event names; jest's host node carries props.
const labelOf = (node: unknown): unknown =>
  typeof node === "object" && node !== null && "props" in node && typeof node.props === "object"
    ? node.props !== null && "accessibilityLabel" in node.props
      ? node.props.accessibilityLabel
      : undefined
    : undefined;

const TEXT = "quran.share.styleText";
const IMAGE = "quran.action.shareImage";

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

  it("opens Text or Image under Share in each view, and a second press closes it", async () => {
    for (const draw of Object.values(VIEWS)) {
      const { unmount } = await renderWithTheme(draw(handlers()));
      expect(expanded(AYAH_ACTION.SHARE)).toBe(false);
      expect(button(TEXT)).toBeNull();

      await press(AYAH_ACTION.SHARE);
      expect(expanded(AYAH_ACTION.SHARE)).toBe(true);
      expect(button(TEXT)).toBeOnTheScreen();
      expect(button(IMAGE)).toBeOnTheScreen();
      expect(controlProblems()).toEqual([]);

      await press(AYAH_ACTION.SHARE);
      expect(expanded(AYAH_ACTION.SHARE)).toBe(false);
      expect(button(TEXT)).toBeNull();
      await act(async () => unmount());
    }
  });

  it("moves the reader's focus to Text when the choice opens", async () => {
    for (const draw of Object.values(VIEWS)) {
      const focus = jest
        .spyOn(AccessibilityInfo, "sendAccessibilityEvent")
        .mockImplementation(() => {});
      // The preset mocks this method, so earlier tests left calls on it.
      focus.mockClear();
      const { unmount } = await renderWithTheme(draw(handlers()));
      await press(AYAH_ACTION.SHARE);
      // Only focus moves count; a spoken status sends its own events.
      const moves = focus.mock.calls
        .filter(([, kind]) => kind === "focus")
        .map(([node]) => labelOf(node));
      expect(moves).toEqual([t(TEXT)]);
      focus.mockRestore();
      await act(async () => unmount());
    }
  });

  it("moves the reader's focus again when Share's choice takes Copy's place", async () => {
    const focus = jest
      .spyOn(AccessibilityInfo, "sendAccessibilityEvent")
      .mockImplementation(() => {});
    focus.mockClear();
    await renderWithTheme(VIEWS[ReaderView.FULL](handlers()));
    await press(AYAH_ACTION.COPY);
    await press(AYAH_ACTION.SHARE);
    const moves = focus.mock.calls
      .filter(([, kind]) => kind === "focus")
      .map(([node]) => labelOf(node));
    expect(moves).toEqual([t("quran.ayahSheet.copyAyah"), t(TEXT)]);
    focus.mockRestore();
  });

  it("keeps one choice open at a time", async () => {
    await renderWithTheme(VIEWS[ReaderView.FULL](handlers()));
    await press(AYAH_ACTION.COPY);
    expect(button("quran.ayahSheet.copyWord")).toBeOnTheScreen();

    await press(AYAH_ACTION.SHARE);
    expect(button("quran.ayahSheet.copyWord")).toBeNull();
    expect(expanded(AYAH_ACTION.COPY)).toBe(false);
    expect(button(TEXT)).toBeOnTheScreen();
  });

  it("gives Copy's choice 44pt targets too", async () => {
    await renderWithTheme(VIEWS[ReaderView.FULL](handlers()));
    await press(AYAH_ACTION.COPY);
    expect(controlProblems()).toEqual([]);
  });

  it("shares the text, closes the choice and says Shared", async () => {
    for (const draw of Object.values(VIEWS)) {
      const h = handlers();
      const { unmount } = await renderWithTheme(draw(h));
      await press(AYAH_ACTION.SHARE);
      await userEvent.press(screen.getByRole("button", { name: t(TEXT) }));

      expect(h.onShareText).toHaveBeenCalledTimes(1);
      expect(h.onShareImage).not.toHaveBeenCalled();
      expect(button(TEXT)).toBeNull();
      expect(expanded(AYAH_ACTION.SHARE)).toBe(false);
      expect(screen.getByTestId(ayahActionTestId(AYAH_ACTION.SHARE))).toHaveTextContent(
        t("quran.action.shared")
      );
      await act(async () => unmount());
    }
  });

  it("says nothing when the reader backs out of the share", async () => {
    const h = { ...handlers(), onShareText: jest.fn(async () => false) };
    await renderWithTheme(VIEWS[ReaderView.SIMPLE](h));
    await press(AYAH_ACTION.SHARE);
    await userEvent.press(screen.getByRole("button", { name: t(TEXT) }));

    expect(button(TEXT)).toBeNull();
    expect(screen.getByTestId(ayahActionTestId(AYAH_ACTION.SHARE))).toHaveTextContent(
      t("quran.action.share")
    );
  });

  it("opens the image card from Image and closes the choice", async () => {
    for (const draw of Object.values(VIEWS)) {
      const h = handlers();
      const { unmount } = await renderWithTheme(draw(h));
      await press(AYAH_ACTION.SHARE);
      await userEvent.press(screen.getByRole("button", { name: t(IMAGE) }));

      expect(h.onShareImage).toHaveBeenCalledTimes(1);
      expect(h.onShareText).not.toHaveBeenCalled();
      expect(button(IMAGE)).toBeNull();
      await act(async () => unmount());
    }
  });
});
