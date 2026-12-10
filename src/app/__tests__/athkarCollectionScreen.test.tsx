import { screen, userEvent } from "@testing-library/react-native";

const mockBack = jest.fn();
const mockNavigate = jest.fn();
let mockCanGoBack = true;
let mockFocused = true;
let mockParams: Record<string, string> = {};
let mockTitle: string | null = "After prayer";
let mockLoaded = true;
let mockFailed = false;
const mockRetry = jest.fn(async () => {});
const mockHold = jest.fn();

jest.mock("expo-router", () => ({
  useRouter: () => ({ back: mockBack, navigate: mockNavigate, canGoBack: () => mockCanGoBack }),
  useIsFocused: () => mockFocused,
  useLocalSearchParams: () => mockParams,
}));
jest.mock("react-native-safe-area-context", () => ({
  ...jest.requireActual("react-native-safe-area-context"),
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));
jest.mock("@/hooks/useInitializeAthkarStores", () => ({
  useInitializeAthkarStores: () => ({
    isMyAthkarInit: mockLoaded,
    isCustomInit: mockLoaded,
    myAthkarFailed: mockFailed,
    customFailed: mockFailed,
    retry: mockRetry,
  }),
}));
// The header's back is pressed here; its own suite covers the rest.
jest.mock("@/components/ui/screen-header", () => {
  const { Text } = jest.requireActual<typeof import("react-native")>("react-native");
  return {
    ScreenHeader: ({ title, back }: { title: string; back: { onPress: () => void } }) => (
      <Text onPress={back.onPress}>{`header ${title}`}</Text>
    ),
  };
});
jest.mock("@/components/ui/screen-header/heldTitles", () => ({
  useHoldBackTitle: (title: string | null) => mockHold(title),
}));
jest.mock("@/hooks/useCollectionTitle", () => ({
  useCollectionTitle: (source: unknown) => (source ? mockTitle : null),
}));
jest.mock("@/components/athkar/session/CollectionSessionScreen", () => {
  const { Text } = jest.requireActual<typeof import("react-native")>("react-native");
  return {
    CollectionSessionScreen: ({
      source,
      title,
      onBack,
    }: {
      source: { kind: string; groupId?: number; categoryId?: number };
      title: string;
      onBack: () => void;
    }) => (
      <Text onPress={onBack}>
        {`reader ${source.kind} ${source.groupId ?? source.categoryId} ${title}`}
      </Text>
    ),
  };
});

/* eslint-disable import/first -- imports must follow jest.mock hoisting */
import AthkarCollectionRoute from "@/app/athkar-collection";
import { SKY_PART } from "@/components/ui/sky-background";
import { COLLECTION_PARAM, SESSION_SOURCE } from "@/constants/AthkarSession";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import { renderWithTheme } from "@/test-helpers/theme";
import i18n from "@/localization/i18n";
import { isSkyRoute } from "@/utils/safeArea";
/* eslint-enable import/first */

const CUSTOM_3 = { [COLLECTION_PARAM.SOURCE]: SESSION_SOURCE.CUSTOM, [COLLECTION_PARAM.ID]: "3" };
const READER = "reader custom 3 After prayer";

describe("the athkar-collection route", () => {
  beforeEach(() => {
    mockBack.mockClear();
    mockNavigate.mockClear();
    mockCanGoBack = true;
    mockFocused = true;
    mockParams = CUSTOM_3;
    mockTitle = "After prayer";
    mockLoaded = true;
    mockFailed = false;
    mockRetry.mockReset();
    mockHold.mockClear();
  });

  it("reads the collection its params name, under its name", async () => {
    await renderWithTheme(<AthkarCollectionRoute />);
    expect(screen.getByText(READER)).toBeOnTheScreen();
    expect(mockBack).not.toHaveBeenCalled();
  });

  it("goes back to the list it came from", async () => {
    await renderWithTheme(<AthkarCollectionRoute />);
    await userEvent.press(screen.getByText(READER));
    expect(mockBack).toHaveBeenCalledTimes(1);
  });

  it("opens the Athkar tab when nothing is behind it", async () => {
    mockCanGoBack = false;
    await renderWithTheme(<AthkarCollectionRoute />);
    await userEvent.press(screen.getByText(READER));
    expect(mockBack).not.toHaveBeenCalled();
    expect(mockNavigate).toHaveBeenCalledWith(BACK_DESTINATION.ATHKAR.href);
  });

  it("leaves when its collection is gone", async () => {
    mockTitle = null;
    await renderWithTheme(<AthkarCollectionRoute />);
    expect(screen.queryByText(READER)).toBeNull();
    expect(mockBack).toHaveBeenCalledTimes(1);
  });

  // Opened cold, the collections are not read yet: a title of null says nothing.
  it("stays through a cold start and reads the collection once it loads", async () => {
    mockLoaded = false;
    mockTitle = null;
    const { rerender } = await renderWithTheme(<AthkarCollectionRoute />);
    expect(mockBack).not.toHaveBeenCalled();
    expect(mockNavigate).not.toHaveBeenCalled();

    mockLoaded = true;
    mockTitle = "After prayer";
    await rerender(<AthkarCollectionRoute />);
    expect(screen.getByText(READER)).toBeOnTheScreen();
    expect(mockBack).not.toHaveBeenCalled();
  });

  describe("when the collections fail to load", () => {
    const HEADER = `header ${i18n.t("athkar.myAthkar")}`;
    beforeEach(() => {
      mockLoaded = false;
      mockFailed = true;
      mockTitle = null;
    });

    it("shows the error and stays", async () => {
      await renderWithTheme(<AthkarCollectionRoute />);

      expect(screen.getByText(i18n.t("athkar.session.loadError.title"))).toBeOnTheScreen();
      expect(mockBack).not.toHaveBeenCalled();
      expect(mockNavigate).not.toHaveBeenCalled();
    });

    it("leaves for the Athkar tab from its header after a cold start", async () => {
      mockCanGoBack = false;
      await renderWithTheme(<AthkarCollectionRoute />);
      await userEvent.press(screen.getByText(HEADER));

      expect(mockNavigate).toHaveBeenCalledWith(BACK_DESTINATION.ATHKAR.href);
    });

    it("loads again on retry, then reads the collection", async () => {
      const { rerender } = await renderWithTheme(<AthkarCollectionRoute />);
      await userEvent.press(screen.getByRole("button", { name: i18n.t("common.retry") }));
      expect(mockRetry).toHaveBeenCalledTimes(1);

      mockLoaded = true;
      mockFailed = false;
      mockTitle = "After prayer";
      await rerender(<AthkarCollectionRoute />);
      expect(screen.getByText(READER)).toBeOnTheScreen();
      expect(screen.queryByText(HEADER)).toBeNull();
    });
  });

  describe("while a retry is loading", () => {
    const HEADER = `header ${i18n.t("athkar.myAthkar")}`;
    beforeEach(() => {
      mockLoaded = false;
      mockFailed = true;
      mockTitle = null;
      // The store clears its failure as the load starts again.
      mockRetry.mockImplementation(async () => {
        mockFailed = false;
      });
    });

    it("keeps its header and shows the load in the panel's place", async () => {
      const { rerender } = await renderWithTheme(<AthkarCollectionRoute />);
      await userEvent.press(screen.getByRole("button", { name: i18n.t("common.retry") }));
      await rerender(<AthkarCollectionRoute />);

      expect(screen.getByText(HEADER)).toBeOnTheScreen();
      expect(screen.getByLabelText(i18n.t("athkar.loading.initializing"))).toBeOnTheScreen();
      expect(screen.queryByText(i18n.t("athkar.session.loadError.title"))).toBeNull();
    });

    it("shows the error again when the retry fails", async () => {
      const { rerender } = await renderWithTheme(<AthkarCollectionRoute />);
      await userEvent.press(screen.getByRole("button", { name: i18n.t("common.retry") }));
      await rerender(<AthkarCollectionRoute />);
      mockFailed = true;
      await rerender(<AthkarCollectionRoute />);

      expect(screen.getByText(i18n.t("athkar.session.loadError.title"))).toBeOnTheScreen();
      expect(screen.getByText(HEADER)).toBeOnTheScreen();
    });
  });

  it("names itself to a back control on a screen above it", async () => {
    await renderWithTheme(<AthkarCollectionRoute />);
    expect(mockHold).toHaveBeenLastCalledWith("After prayer");
  });

  it("leaves when its params name no collection", async () => {
    mockParams = { [COLLECTION_PARAM.SOURCE]: SESSION_SOURCE.CUSTOM };
    await renderWithTheme(<AthkarCollectionRoute />);
    expect(mockBack).toHaveBeenCalledTimes(1);
  });

  // The editor on top deletes the group and goes back itself.
  it("waits for focus before it leaves, so it never pops the screen above", async () => {
    mockTitle = null;
    mockFocused = false;
    const { rerender } = await renderWithTheme(<AthkarCollectionRoute />);
    expect(mockBack).not.toHaveBeenCalled();

    mockFocused = true;
    await rerender(<AthkarCollectionRoute />);
    expect(mockBack).toHaveBeenCalledTimes(1);
  });

  it("draws one sky under the screen, from the status bar down", async () => {
    await renderWithTheme(<AthkarCollectionRoute />);
    expect(screen.getAllByTestId(SKY_PART.CANVAS, { includeHiddenElements: true })).toHaveLength(1);
    expect(isSkyRoute(BACK_DESTINATION.ATHKAR_COLLECTION.route)).toBe(true);
  });
});
