import { screen, userEvent } from "@testing-library/react-native";

import {
  SESSION_DONE_ID,
  SESSION_DONE_PART,
  SessionDone,
} from "@/components/athkar/session/SessionDone";
import { AppLocale } from "@/enums/app";
import i18n from "@/localization/i18n";
import { useAppStore } from "@/stores/app";
import { renderWithTheme } from "@/test-helpers/theme";

const MESSAGE = "Morning athkar complete for today";
const NEXT = "Evening athkar start at Asr";
const t = i18n.t.bind(i18n);

type Options = { onUndo?: (() => void) | null; next?: string; onSeeAll?: () => void };

const renderDone = ({ onUndo = null, next, onSeeAll = jest.fn() }: Options = {}) =>
  renderWithTheme(
    <SessionDone
      message={MESSAGE}
      announce={false}
      onSeeAll={onSeeAll}
      onUndo={onUndo}
      next={next}
    />
  );

beforeAll(() => useAppStore.setState({ locale: AppLocale.EN }));

describe("SessionDone", () => {
  it("shows the message it is given, a check and the blessing", async () => {
    await renderDone();
    expect(screen.getByTestId(SESSION_DONE_ID)).toBeOnTheScreen();
    expect(
      screen.getByTestId(SESSION_DONE_PART.MARK, { includeHiddenElements: true })
    ).toBeOnTheScreen();
    expect(screen.getByText(MESSAGE)).toBeOnTheScreen();
    expect(screen.getByText(t("athkar.focus.mayAllahAccept"))).toBeOnTheScreen();
  });

  it("opens the list from See all", async () => {
    const onSeeAll = jest.fn();
    await renderDone({ onSeeAll });
    await userEvent.press(screen.getByRole("button", { name: t("athkar.done.seeAll") }));
    expect(onSeeAll).toHaveBeenCalledTimes(1);
  });

  it("offers undoing the last count only when there is one to undo", async () => {
    const onUndo = jest.fn();
    const { rerender } = await renderDone({ onUndo });
    await userEvent.press(screen.getByRole("button", { name: t("athkar.done.undoLast") }));
    expect(onUndo).toHaveBeenCalledTimes(1);

    await rerender(
      <SessionDone message={MESSAGE} announce={false} onSeeAll={jest.fn()} onUndo={null} />
    );
    expect(screen.queryByRole("button", { name: t("athkar.done.undoLast") })).toBeNull();
  });

  it("tells a screen reader what each action does", async () => {
    await renderDone({ onUndo: jest.fn() });
    const seeAll = screen.getByRole("button", { name: t("athkar.done.seeAll") });
    const undo = screen.getByRole("button", { name: t("athkar.done.undoLast") });

    expect(seeAll.props.accessibilityHint).toBe(t("a11y.athkar.sessionListHint"));
    expect(undo.props.accessibilityHint).toBe(t("a11y.athkar.undoLastHint"));
  });

  it("names when the other period starts, under the card, when it is given", async () => {
    await renderDone({ next: NEXT });
    expect(screen.getByText(NEXT)).toBeOnTheScreen();
  });

  it("draws no next-period line without one", async () => {
    await renderDone();
    expect(screen.queryByTestId(SESSION_DONE_PART.NEXT)).toBeNull();
  });
});
