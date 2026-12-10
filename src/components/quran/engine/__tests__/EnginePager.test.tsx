import { act, screen } from "@testing-library/react-native";
import { useState, type ComponentProps } from "react";

import EnginePager from "@/components/quran/engine/EnginePager";
import { MushafVersion } from "@/enums/quran";
import { PageTone } from "@/enums/quranReader";
import { resetQvpApi } from "@/test-helpers/qvpMock";
import { renderWithTheme } from "@/test-helpers/theme";
import { engineThemeFor } from "@/utils/engineTheme";

jest.mock("@quran.ws/qvp-react-native", () => jest.requireActual("@/test-helpers/qvpMock"));
jest.mock("@/components/quran/PageNumber", () => ({ __esModule: true, default: () => null }));

type PagerProps = ComponentProps<typeof EnginePager>;

// The reader holds the page; the pager asks it to turn.
const Host = ({
  start,
  onPageChange,
  ...rest
}: Omit<PagerProps, "page" | "onPageChange"> & {
  start: number;
  onPageChange: (page: number) => void;
}) => {
  const [page, setPage] = useState(start);
  return (
    <EnginePager
      {...rest}
      page={page}
      onPageChange={(next) => {
        setPage(next);
        onPageChange(next);
      }}
    />
  );
};

const uri = (page: number) => `file:///e/${String(page).padStart(3, "0")}.qvp`;

const renderPager = async (initialPage: number, onPageChange = jest.fn()) => {
  await renderWithTheme(
    <Host
      start={initialPage}
      pageUri={uri}
      wordsUri={(p) => uri(p).replace(".qvp", ".words.json")}
      colors={engineThemeFor({ tone: PageTone.NEDAA, scheme: "light" })}
      dress={null}
      version={MushafVersion.V4}
      tone={PageTone.NEDAA}
      scheme="light"
      onPageChange={onPageChange}
    />
  );
  return onPageChange;
};

const shown = () =>
  screen
    .getAllByTestId("qvp-page-view", { includeHiddenElements: true })
    .map((v) => Number(/(\d{3})\.qvp$/.exec(v.props.pageUri)?.[1]));

const swipe = async (page: number, pages: number) => {
  const view = screen
    .getAllByTestId("qvp-page-view", { includeHiddenElements: true })
    .find((v) => v.props.pageUri === uri(page));
  await act(async () => view?.props.onSwipe({ pages }));
};

beforeEach(resetQvpApi);

describe("EnginePager", () => {
  it("keeps the page and its two neighbours mounted", async () => {
    await renderPager(10);
    expect(shown().sort((a, b) => a - b)).toEqual([9, 10, 11]);
  });

  it("turns by the engine's page count, in reading order", async () => {
    const onPageChange = await renderPager(10);
    await swipe(10, 1);
    expect(onPageChange).toHaveBeenLastCalledWith(11);
    expect(shown().sort((a, b) => a - b)).toEqual([10, 11, 12]);
    await swipe(11, -1);
    expect(onPageChange).toHaveBeenLastCalledWith(10);
  });

  it("stops at the first and last page", async () => {
    const onPageChange = await renderPager(604);
    expect(shown().sort((a, b) => a - b)).toEqual([603, 604]);
    await swipe(604, 1);
    expect(onPageChange).not.toHaveBeenCalled();
  });
});

describe("EnginePager taps", () => {
  it("passes a tap on the page or a word to the reader", async () => {
    const onTap = jest.fn();
    await renderWithTheme(
      <Host
        start={3}
        onPageChange={jest.fn()}
        pageUri={uri}
        wordsUri={uri}
        colors={engineThemeFor({ tone: PageTone.NEDAA, scheme: "light" })}
        dress={null}
        version={MushafVersion.V4}
        tone={PageTone.NEDAA}
        scheme="light"
        onTap={onTap}
      />
    );
    const view = screen.getByTestId("qvp-page-view");
    await act(async () => view.props.onEmptyTap());
    await act(async () => view.props.onWordTap({}));
    expect(onTap).toHaveBeenCalledTimes(2);
  });
});
