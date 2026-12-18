import { act, screen, userEvent } from "@testing-library/react-native";
import { AccessibilityInfo, Text } from "react-native";

import EnginePageSizeChoice from "@/components/quran/engine/EnginePageSizeChoice";
import { EnginePageSize } from "@/enums/quranReader";
import { useEnginePageSize } from "@/hooks/useEnginePageSize";
import type { Frame } from "@/hooks/useMeasuredFrame";
import i18n from "@/localization/i18n";
import { useQuranReaderStore as store } from "@/stores/quranReader";
import { renderWithTheme } from "@/test-helpers/theme";

jest.mock(
  "expo-sqlite/kv-store",
  () => jest.requireActual("@/test-helpers/memoryKvStore").memoryKvStoreModule
);
jest.mock("react-native-safe-area-context", () =>
  jest.requireActual("@/test-helpers/safeAreaMock")
);
jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("@/hooks/useHaptic", () => jest.requireActual("@/test-helpers/hapticMock"));

const IPAD_LANDSCAPE = { width: 1210, height: 810 };
const IPAD_PORTRAIT = { width: 834, height: 1186 };
const PHONE = { width: 430, height: 839 };
// Large, but so short that a whole page's lines fall under a phone's.
const SHORT_SIDEWAYS = { width: 900, height: 600 };

let mockWindow: Frame = IPAD_LANDSCAPE;
let mockIsPad = true;
jest.mock("@/hooks/useEngineReaderLayout", () => {
  const actual = jest.requireActual("@/hooks/useEngineReaderLayout");
  return {
    ...actual,
    useEngineReaderLayout: () =>
      actual.engineReaderLayout(mockWindow, {
        isPad: mockIsPad,
        insets: { top: 0, bottom: 0, left: 0, right: 0 },
        twoPages: true,
      }),
  };
});

const t = i18n.t.bind(i18n);
const whole = () => screen.getByRole("radio", { name: t("quran.engine.pageSize.whole") });
const larger = () => screen.getByRole("radio", { name: t("quran.engine.pageSize.larger") });
const done = () => screen.getByRole("button", { name: t("quran.engine.pageSize.done") });

// A reader body: the size its pages take, and the pick while it is asked.
const Host = ({ frame, ask }: { frame: Frame | null; ask?: boolean }) => {
  const size = useEnginePageSize(frame, { ask });
  return (
    <>
      <Text>{size.ready ? `pages: ${size.pageSize}` : "pages: waiting"}</Text>
      {size.asking ? (
        <EnginePageSizeChoice
          value={size.pageSize}
          onChange={size.tryOut}
          onConfirm={size.confirm}
        />
      ) : null}
    </>
  );
};

const renderOn = (frame: Frame | null, isPad: boolean, ask?: boolean) => {
  mockWindow = frame ?? IPAD_LANDSCAPE;
  mockIsPad = isPad;
  return renderWithTheme(<Host frame={frame} ask={ask} />);
};

const announce = jest.spyOn(AccessibilityInfo, "announceForAccessibility");

beforeEach(() => {
  store.setState({ pageSize: null });
  announce.mockClear();
});

describe("the first-open pick of a page size", () => {
  it.each([
    ["sideways", IPAD_LANDSCAPE],
    ["upright", IPAD_PORTRAIT],
  ])("opens an iPad held %s on the whole page, with the pick over it", async (_, frame) => {
    await renderOn(frame, true);
    expect(screen.getByText(`pages: ${EnginePageSize.WHOLE}`)).toBeTruthy();
    expect(whole()).toBeSelected();
    expect(larger()).not.toBeSelected();
    expect(screen.getByText(t("quran.engine.pageSize.changeLater"))).toBeTruthy();
  });

  it("opens a window too short for a readable whole page on the larger page", async () => {
    await renderOn(SHORT_SIDEWAYS, false);
    expect(screen.getByText(`pages: ${EnginePageSize.LARGER}`)).toBeTruthy();
    expect(larger()).toBeSelected();
  });

  it("names the group and its two values for a screen reader", async () => {
    await renderOn(IPAD_LANDSCAPE, true);
    expect(screen.getByLabelText(t("quran.engine.pageSize.label"))).toHaveProp(
      "accessibilityRole",
      "radiogroup"
    );
    expect(screen.getAllByRole("radio")).toHaveLength(2);
  });

  it("redraws the live page at each value without storing it", async () => {
    await renderOn(IPAD_LANDSCAPE, true);
    await userEvent.press(larger());
    expect(screen.getByText(`pages: ${EnginePageSize.LARGER}`)).toBeTruthy();
    expect(store.getState().pageSize).toBeNull();
    await userEvent.press(whole());
    expect(screen.getByText(`pages: ${EnginePageSize.WHOLE}`)).toBeTruthy();
  });

  it("stores the value in view on Done and leaves the page", async () => {
    await renderOn(IPAD_LANDSCAPE, true);
    await userEvent.press(larger());
    await userEvent.press(done());
    expect(store.getState().pageSize).toBe(EnginePageSize.LARGER);
    expect(screen.queryByRole("radio")).toBeNull();
    expect(screen.getByText(`pages: ${EnginePageSize.LARGER}`)).toBeTruthy();
  });

  it("stores the whole page when Done is the first press", async () => {
    await renderOn(IPAD_LANDSCAPE, true);
    await userEvent.press(done());
    expect(store.getState().pageSize).toBe(EnginePageSize.WHOLE);
  });

  it("does not ask a reader who already picked", async () => {
    store.setState({ pageSize: EnginePageSize.WHOLE });
    await renderOn(IPAD_LANDSCAPE, true);
    expect(screen.queryByRole("radio")).toBeNull();
    expect(screen.getByText(`pages: ${EnginePageSize.WHOLE}`)).toBeTruthy();
  });

  it("asks nothing on a phone, and stores nothing", async () => {
    await renderOn(PHONE, false);
    expect(screen.queryByRole("radio")).toBeNull();
    expect(store.getState().pageSize).toBeNull();
  });

  it("waits for the reader's box before it asks", async () => {
    await renderOn(null, true);
    expect(screen.queryByRole("radio")).toBeNull();
  });

  it("reopens over a stored pick when a developer route asks", async () => {
    store.setState({ pageSize: EnginePageSize.LARGER });
    await renderOn(IPAD_LANDSCAPE, true, true);
    expect(larger()).toBeSelected();
  });

  it("tells a screen reader once that the pick is open", async () => {
    await renderOn(IPAD_LANDSCAPE, true);
    await userEvent.press(larger());
    expect(announce).toHaveBeenCalledTimes(1);
    expect(announce).toHaveBeenCalledWith(t("quran.engine.pageSize.spoken"));
  });

  it("says nothing where it does not ask", async () => {
    store.setState({ pageSize: EnginePageSize.WHOLE });
    await renderOn(IPAD_LANDSCAPE, true);
    expect(announce).not.toHaveBeenCalled();
  });
});

describe("the page size before the stored pick is read", () => {
  // The store as a cold start finds it: defaults first, the stored pick later.
  const hasHydrated = jest.spyOn(store.persist, "hasHydrated");
  const onFinishHydration = jest.spyOn(store.persist, "onFinishHydration");
  afterAll(() => {
    hasHydrated.mockRestore();
    onFinishHydration.mockRestore();
  });

  const coldStart = () => {
    let read = false;
    let finished: () => void = () => {};
    hasHydrated.mockImplementation(() => read);
    onFinishHydration.mockImplementation((listener) => {
      finished = () => listener(store.getState());
      return () => {};
    });
    return async (stored: EnginePageSize | null) => {
      await act(async () => {
        store.setState({ pageSize: stored });
        read = true;
        finished();
      });
    };
  };

  it("holds the pages and the pick, then shows a stored larger page without asking", async () => {
    const arrive = coldStart();
    await renderOn(IPAD_LANDSCAPE, true);
    expect(screen.getByText("pages: waiting")).toBeTruthy();
    expect(screen.queryByRole("radio")).toBeNull();
    await arrive(EnginePageSize.LARGER);
    expect(screen.getByText(`pages: ${EnginePageSize.LARGER}`)).toBeTruthy();
    expect(screen.queryByRole("radio")).toBeNull();
  });

  it("asks once the store is read and holds no pick", async () => {
    const arrive = coldStart();
    await renderOn(IPAD_LANDSCAPE, true);
    await arrive(null);
    expect(screen.getByText(`pages: ${EnginePageSize.WHOLE}`)).toBeTruthy();
    expect(whole()).toBeSelected();
  });
});
