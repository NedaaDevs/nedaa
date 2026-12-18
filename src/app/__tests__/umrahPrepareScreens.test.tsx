// First: expo-router's testing library re-mocks Reanimated as it loads, and
// the screens must bind to the mock below, not to its empty one.
import PrepareHub from "@/app/umrah/prepare/index";
import ChecklistScreen from "@/app/umrah/prepare/checklist";
import GarmentsScreen from "@/app/umrah/prepare/ihram";
import MiqatScreen from "@/app/umrah/prepare/miqat";
import ProhibitionsScreen from "@/app/umrah/prepare/prohibitions";
import { Linking, Text } from "react-native";
import { Stack, router, usePathname } from "expo-router";
import { act, userEvent, within } from "@testing-library/react-native";
import { renderRouter, screen } from "expo-router/testing-library";

import { rootScreenLayout } from "@/components/navigation/screen-edge";
import { PANE_PART } from "@/components/ui/pane-pair";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import { getMinistryLink, PRE_UMRAH_CHECKLIST } from "@/constants/UmrahChecklist";
import { UMRAH_AUDIENCE_TEXT } from "@/constants/UmrahGuide";
import { MIQAT_POINTS } from "@/constants/UmrahMiqat";
import { IHRAM_PROHIBITIONS } from "@/constants/UmrahProhibitions";
import { AppLocale } from "@/enums/app";
import { MIQAT_ID, UMRAH_AUDIENCE, type Gender, type MiqatId } from "@/enums/umrah";
import i18n from "@/localization/i18n";
import { useAppStore } from "@/stores/app";
import { usePreferencesStore } from "@/stores/preferences";
import { UMRAH_GUIDE_STORAGE, useUmrahGuideStore } from "@/stores/umrahGuide";
import { memoryKv, resetMemoryKv } from "@/test-helpers/memoryKvStore";
import { PHONE, WINDOWS, setWindow } from "@/test-helpers/window";
import { ThemeProvider } from "@/test-helpers/theme";
import type { MiqatPoint } from "@/types/umrah";

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("@gorhom/bottom-sheet", () => jest.requireActual("@/test-helpers/bottomSheetMock"));
jest.mock(
  "expo-sqlite/kv-store",
  () => jest.requireActual("@/test-helpers/memoryKvStore").memoryKvStoreModule
);
jest.mock("@/services/umrah-db", () => ({
  UmrahDB: {
    initialize: jest.fn(async () => {}),
    saveRecord: jest.fn(async () => {}),
    getHistory: jest.fn(async () => []),
  },
}));
// One error log for every logger, called through lazily: the screens make
// their loggers on import, before this file's consts exist.
const mockLogError = jest.fn();
jest.mock("@/utils/appLogger", () => ({
  AppLogger: {
    registerReportSection: jest.fn(),
    create: () => ({
      i: jest.fn(),
      w: jest.fn(),
      e: (...args: unknown[]) => mockLogError(...args),
    }),
  },
}));

const t = i18n.t.bind(i18n);
const store = () => useUmrahGuideStore.getState();

const miqatOf = (id: MiqatId): MiqatPoint => {
  const found = MIQAT_POINTS.find((point) => point.id === id);
  if (!found) throw new Error(`no miqat ${id}`);
  return found;
};
const NAJD = miqatOf(MIQAT_ID.QARN_AL_MANAZIL);
const INSIDE = MIQAT_POINTS.filter((point) => point.isInsideMakkah);
const forAudience = (audience: Gender) =>
  IHRAM_PROHIBITIONS.filter((item) => item.appliesTo === audience);

/** A named radio group; its frame is not itself focusable, so found by label. */
const radioGroup = (name: string) => {
  const group = screen.getByLabelText(name);
  expect(group).toHaveProp("accessibilityRole", "radiogroup");
  return group;
};

/** The closest radio group a node sits in, as a screen reader counts it. */
const nearestGroup = (node: ReturnType<typeof screen.getByRole>) => {
  let at = node.parent;
  while (at && at.props.accessibilityRole !== "radiogroup") at = at.parent;
  return at;
};

const Pathname = () => <Text testID="pathname">{usePathname()}</Text>;

const renderPrepare = (href: string, withRootLayout = false) =>
  renderRouter(
    {
      ...(withRootLayout
        ? {
            _layout: () => (
              <Stack screenOptions={{ headerShown: false }} screenLayout={rootScreenLayout} />
            ),
          }
        : {}),
      [BACK_DESTINATION.UMRAH_PREPARE.route]: () => <PrepareHub />,
      [BACK_DESTINATION.UMRAH_MIQAT.route]: () => <MiqatScreen />,
      [BACK_DESTINATION.UMRAH_IHRAM.route]: () => <GarmentsScreen />,
      [BACK_DESTINATION.UMRAH_PROHIBITIONS.route]: () => <ProhibitionsScreen />,
      [BACK_DESTINATION.UMRAH_CHECKLIST.route]: () => <ChecklistScreen />,
      [BACK_DESTINATION.UMRAH.route]: () => <Pathname />,
    },
    {
      initialUrl: href,
      wrapper: ({ children }) => <ThemeProvider>{children}</ThemeProvider>,
    }
  );

beforeEach(() => {
  mockLogError.mockClear();
  resetMemoryKv();
  useAppStore.setState({ locale: AppLocale.EN });
  usePreferencesStore.setState({ useWesternNumerals: true });
  useUmrahGuideStore.setState({
    activeProgress: null,
    selectedGender: UMRAH_AUDIENCE.MAN,
    selectedMiqat: null,
    preChecklist: {},
  });
});

describe("the Prepare hub", () => {
  const row = (title: string) => screen.getByRole("button", { name: new RegExp(`^${title}`) });

  it.each([false, true])("opens topics in the same stack on a wide window (%s)", async (wide) => {
    const { UMRAH_PREPARE, UMRAH_IHRAM, UMRAH_CHECKLIST } = BACK_DESTINATION;
    try {
      const phone = { ...PHONE, width: 390 };
      await setWindow(wide ? WINDOWS.ipad11 : phone);
      const result = await renderPrepare(UMRAH_PREPARE.href, true);
      const garments = new RegExp(`^${t(UMRAH_IHRAM.title)}`);
      const checklist = new RegExp(`^${t(UMRAH_CHECKLIST.title)}`);
      await userEvent.press(row(t(UMRAH_IHRAM.title)));
      expect(screen).toHavePathname(UMRAH_IHRAM.href);

      if (wide) {
        const list = () => within(screen.getByTestId(PANE_PART.START));
        const page = () => within(screen.getByTestId(PANE_PART.END));
        expect(list().getByRole("button", { name: garments, selected: true })).toBeOnTheScreen();
        const women = t(UMRAH_AUDIENCE_TEXT[UMRAH_AUDIENCE.WOMAN].title);
        await userEvent.press(page().getByRole("radio", { name: women }));
        const garmentsText = t("umrah.prepare.ihram.womenHijab");
        const selectedGuidance = page().getByText(garmentsText);
        await setWindow(phone);
        expect(screen.queryByTestId(PANE_PART.START)).toBeNull();
        expect(page().getByText(garmentsText)).toBe(selectedGuidance);
        await setWindow(WINDOWS.ipad11);
        expect(page().getByText(garmentsText)).toBe(selectedGuidance);

        await userEvent.press(list().getByRole("button", { name: checklist }));
        expect(screen).toHavePathname(UMRAH_CHECKLIST.href);
        expect(result.getRouterState()?.routes[0]?.state?.routes.map(({ name }) => name)).toEqual([
          UMRAH_PREPARE.route,
          UMRAH_CHECKLIST.route,
        ]);
      } else {
        expect(screen.queryByRole("button", { name: checklist })).toBeNull();
      }
    } finally {
      await setWindow(PHONE);
    }
  });

  it("names each part's current value on its row", async () => {
    useUmrahGuideStore.setState({
      selectedMiqat: NAJD.id,
      preChecklist: { [PRE_UMRAH_CHECKLIST[0].id]: true, [PRE_UMRAH_CHECKLIST[1].id]: true },
    });
    await renderPrepare(BACK_DESTINATION.UMRAH_PREPARE.href);

    expect(row(t("umrah.menu.audience"))).toHaveAccessibleName(
      t("a11y.join", {
        first: t("umrah.menu.audience"),
        second: t(UMRAH_AUDIENCE_TEXT[UMRAH_AUDIENCE.MAN].title),
      })
    );
    expect(within(row(t("umrah.prepare.miqat.title"))).getByText(NAJD.nameEn)).toBeOnTheScreen();
    expect(
      within(row(t("umrah.prepare.prohibitions.title"))).getByText(
        String(IHRAM_PROHIBITIONS.length)
      )
    ).toBeOnTheScreen();
    expect(
      within(row(t("umrah.prepare.checklist.heading"))).getByText(
        t("umrah.prepare.checklist.value", { done: 2, total: PRE_UMRAH_CHECKLIST.length })
      )
    ).toBeOnTheScreen();
  });

  it("says the miqat is not set until one is chosen", async () => {
    await renderPrepare(BACK_DESTINATION.UMRAH_PREPARE.href);

    expect(
      within(row(t("umrah.prepare.miqat.title"))).getByText(t("umrah.miqat.notSet"))
    ).toBeOnTheScreen();
  });

  // Each row against a landmark only the screen it opens shows.
  it.each([
    ["umrah.prepare.miqat.title", () => screen.getByText(t("umrah.prepare.miqat.question"))],
    ["umrah.prepare.garments.title", () => screen.getByText(t("umrah.prepare.ihram.menRida"))],
    [
      "umrah.prepare.prohibitions.title",
      () => screen.getByText(forAudience(UMRAH_AUDIENCE.BOTH)[0].titleEn),
    ],
    ["umrah.prepare.checklist.heading", () => screen.getAllByRole("checkbox")[0]],
  ])("opens %s from its row", async (title, landmark) => {
    await renderPrepare(BACK_DESTINATION.UMRAH_PREPARE.href);

    await userEvent.press(row(t(title)));

    expect(landmark()).toBeOnTheScreen();
  });

  it("tells a screen reader what each row opens", async () => {
    await renderPrepare(BACK_DESTINATION.UMRAH_PREPARE.href);

    expect(row(t("umrah.menu.audience"))).toHaveProp(
      "accessibilityHint",
      t("a11y.umrah.audienceHint")
    );
    expect(row(t("umrah.prepare.miqat.title"))).toHaveProp(
      "accessibilityHint",
      t("a11y.umrah.miqatFinderHint")
    );
    for (const title of [
      "umrah.prepare.garments.title",
      "umrah.prepare.prohibitions.title",
      "umrah.prepare.checklist.heading",
    ])
      expect(row(t(title))).toHaveProp("accessibilityHint", t("a11y.opens", { name: t(title) }));
  });

  it("changes who the guide is for from its row", async () => {
    await renderPrepare(BACK_DESTINATION.UMRAH_PREPARE.href);

    await userEvent.press(row(t("umrah.menu.audience")));
    await userEvent.press(
      screen.getByRole("radio", {
        name: new RegExp(t(UMRAH_AUDIENCE_TEXT[UMRAH_AUDIENCE.WOMAN].title)),
      })
    );
    await userEvent.press(screen.getByRole("button", { name: t("common.save") }));

    expect(store().selectedGender).toBe(UMRAH_AUDIENCE.WOMAN);
  });

  it("saves the audience from the list beside a directly opened topic", async () => {
    try {
      await setWindow(WINDOWS.ipad11);
      await renderPrepare(BACK_DESTINATION.UMRAH_CHECKLIST.href, true);

      const list = within(screen.getByTestId(PANE_PART.START));
      await userEvent.press(
        list.getByRole("button", { name: new RegExp(t("umrah.menu.audience")) })
      );
      const women = t(UMRAH_AUDIENCE_TEXT[UMRAH_AUDIENCE.WOMAN].title);
      await userEvent.press(screen.getByRole("radio", { name: new RegExp(women) }));
      await userEvent.press(screen.getByRole("button", { name: t("common.save") }));

      expect(store().selectedGender).toBe(UMRAH_AUDIENCE.WOMAN);
      expect(list.getByText(women)).toBeOnTheScreen();
      expect(screen).toHavePathname(BACK_DESTINATION.UMRAH_CHECKLIST.href);
    } finally {
      await setWindow(PHONE);
    }
  });

  it("keeps the opener behind a topic opened outside Prepare on a wide window", async () => {
    const { UMRAH, UMRAH_MIQAT, UMRAH_PREPARE } = BACK_DESTINATION;
    try {
      await setWindow(WINDOWS.ipad11);
      const result = await renderPrepare(UMRAH.href, true);
      await act(() => router.push(UMRAH_MIQAT.href));
      const stack = () => result.getRouterState()?.routes[0]?.state?.routes.map(({ name }) => name);

      expect(stack()).toEqual([UMRAH.route, UMRAH_MIQAT.route]);
      expect(
        within(screen.getByTestId(PANE_PART.START)).getByText(t(UMRAH_PREPARE.title))
      ).toBeOnTheScreen();
      const page = within(screen.getByTestId(PANE_PART.END));
      await userEvent.press(page.getByRole("button", { name: new RegExp(t(UMRAH.title)) }));
      expect(stack()).toEqual([UMRAH.route]);
    } finally {
      await setWindow(PHONE);
    }
  });

  it("opens the Ministry's guide in the browser", async () => {
    const open = jest.spyOn(Linking, "openURL").mockResolvedValue(undefined);
    await renderPrepare(BACK_DESTINATION.UMRAH_PREPARE.href);

    await userEvent.press(
      screen.getByRole("link", { name: new RegExp(t("umrah.prepare.ministry")) })
    );

    expect(open).toHaveBeenCalledWith(getMinistryLink(AppLocale.EN));
  });

  it("logs it when the browser cannot open the guide", async () => {
    const failure = new Error("no browser");
    jest.spyOn(Linking, "openURL").mockRejectedValue(failure);
    await renderPrepare(BACK_DESTINATION.UMRAH_PREPARE.href);

    await userEvent.press(
      screen.getByRole("link", { name: new RegExp(t("umrah.prepare.ministry")) })
    );

    expect(mockLogError).toHaveBeenCalledWith(
      "UmrahPrepare",
      "Ministry guide failed to open",
      failure
    );
  });
});

describe("the miqat", () => {
  const origin = (point: MiqatPoint) =>
    screen.getByRole("radio", { name: new RegExp(`^${t(point.originKey)}`) });

  it("is chosen by where the person comes from, and shown with its distance", async () => {
    await renderPrepare(BACK_DESTINATION.UMRAH_MIQAT.href);

    await userEvent.press(origin(NAJD));

    expect(store().selectedMiqat).toBe(NAJD.id);
    expect(origin(NAJD)).toBeSelected();
    // Once on its row, once in the result.
    expect(screen.getAllByText(NAJD.nameEn)).toHaveLength(2);
    expect(
      screen.getByText(new RegExp(`${NAJD.distanceFromMakkahKm} km from Makkah`))
    ).toBeOnTheScreen();
  });

  it("offers every place as one choice, set out by outside and inside Makkah", async () => {
    await renderPrepare(BACK_DESTINATION.UMRAH_MIQAT.href);

    const group = radioGroup(t("umrah.prepare.miqat.question"));
    const radios = within(group).getAllByRole("radio");
    expect(radios).toHaveLength(MIQAT_POINTS.length);
    // No smaller group between a place and the question it answers.
    for (const radio of radios) expect(nearestGroup(radio)).toBe(group);
    expect(within(group).getByText(t("umrah.prepare.miqat.fromOutside"))).toBeOnTheScreen();
    expect(within(group).getByText(t("umrah.prepare.miqat.insideGroup"))).toBeOnTheScreen();
    expect(INSIDE).toHaveLength(1);
  });

  it("is remembered after the app restarts", async () => {
    // The choice the miqat screen saves, as the test above shows.
    store().setSelectedMiqat(NAJD.id);

    // A restart starts from empty state and reads the device's copy; clearing
    // the state writes through, so the copy is put back before the read.
    const saved = memoryKv.get(UMRAH_GUIDE_STORAGE.KEY);
    useUmrahGuideStore.setState({ selectedMiqat: null });
    if (saved) memoryKv.set(UMRAH_GUIDE_STORAGE.KEY, saved);
    await useUmrahGuideStore.persist.rehydrate();
    await renderPrepare(BACK_DESTINATION.UMRAH_PREPARE.href);

    expect(screen.getByText(NAJD.nameEn)).toBeOnTheScreen();
  });
});

describe("the Ihram garments", () => {
  it("opens on the guide's choice and switches between men and women", async () => {
    await renderPrepare(BACK_DESTINATION.UMRAH_IHRAM.href);

    expect(screen.getByText(t("umrah.prepare.ihram.menRida"))).toBeOnTheScreen();
    expect(screen.queryByText(t("umrah.prepare.ihram.womenHijab"))).toBeNull();

    await userEvent.press(
      screen.getByRole("radio", { name: t(UMRAH_AUDIENCE_TEXT[UMRAH_AUDIENCE.WOMAN].title) })
    );

    expect(screen.getByText(t("umrah.prepare.ihram.womenHijab"))).toBeOnTheScreen();
    expect(screen.queryByText(t("umrah.prepare.ihram.menRida"))).toBeNull();
    // The switch shows the other set; who the guide is for stays as chosen.
    expect(store().selectedGender).toBe(UMRAH_AUDIENCE.MAN);
  });

  it("shows the saved audience after it changes while garments are open", async () => {
    useUmrahGuideStore.setState({ selectedGender: UMRAH_AUDIENCE.BOTH });
    await renderPrepare(BACK_DESTINATION.UMRAH_IHRAM.href);

    await act(async () => useUmrahGuideStore.setState({ selectedGender: UMRAH_AUDIENCE.WOMAN }));

    expect(screen.getByText(t("umrah.prepare.ihram.womenHijab"))).toBeOnTheScreen();
    expect(screen.queryByText(t("umrah.prepare.ihram.menRida"))).toBeNull();
  });

  it("opens on the women's set for a woman's guide", async () => {
    useUmrahGuideStore.setState({ selectedGender: UMRAH_AUDIENCE.WOMAN });
    await renderPrepare(BACK_DESTINATION.UMRAH_IHRAM.href);

    expect(screen.getByText(t("umrah.prepare.ihram.womenHijab"))).toBeOnTheScreen();
    expect(screen.queryByText(t("umrah.prepare.ihram.menRida"))).toBeNull();
  });

  it("shows both sets, each headed, with no switch for both", async () => {
    useUmrahGuideStore.setState({ selectedGender: UMRAH_AUDIENCE.BOTH });
    await renderPrepare(BACK_DESTINATION.UMRAH_IHRAM.href);

    expect(screen.getByRole("header", { name: t("umrah.prepare.ihram.menTitle") })).toBeTruthy();
    expect(screen.getByRole("header", { name: t("umrah.prepare.ihram.womenTitle") })).toBeTruthy();
    expect(screen.queryByLabelText(t("umrah.prepare.garments.for"))).toBeNull();
  });
});

describe("the Ihram prohibitions", () => {
  const OTHER_ROW = {
    [UMRAH_AUDIENCE.MAN]: "umrah.prepare.prohibitions.womenOnly",
    [UMRAH_AUDIENCE.WOMAN]: "umrah.prepare.prohibitions.menOnly",
  } as const;

  it.each([
    [UMRAH_AUDIENCE.MAN, UMRAH_AUDIENCE.WOMAN],
    [UMRAH_AUDIENCE.WOMAN, UMRAH_AUDIENCE.MAN],
  ] as const)(
    "for %s lists everyone's and their own, the %s's behind one row",
    async (audience, other) => {
      useUmrahGuideStore.setState({ selectedGender: audience });
      await renderPrepare(BACK_DESTINATION.UMRAH_PROHIBITIONS.href);

      for (const item of [...forAudience(UMRAH_AUDIENCE.BOTH), ...forAudience(audience)])
        expect(screen.getByText(item.titleEn)).toBeOnTheScreen();
      for (const item of forAudience(other)) expect(screen.queryByText(item.titleEn)).toBeNull();

      await userEvent.press(
        screen.getByRole("button", { name: new RegExp(`^${t(OTHER_ROW[audience])}`) })
      );

      for (const item of forAudience(other))
        expect(screen.getByText(item.titleEn)).toBeOnTheScreen();
    }
  );

  it("lists all of them for both", async () => {
    useUmrahGuideStore.setState({ selectedGender: UMRAH_AUDIENCE.BOTH });
    await renderPrepare(BACK_DESTINATION.UMRAH_PROHIBITIONS.href);

    for (const item of IHRAM_PROHIBITIONS) expect(screen.getByText(item.titleEn)).toBeOnTheScreen();
  });
});

describe("the pre-travel checklist", () => {
  it("ticks an item and counts it, and keeps the tick", async () => {
    await renderPrepare(BACK_DESTINATION.UMRAH_CHECKLIST.href);
    const [first] = PRE_UMRAH_CHECKLIST;

    expect(screen.getAllByRole("checkbox")).toHaveLength(PRE_UMRAH_CHECKLIST.length);
    await userEvent.press(screen.getByRole("checkbox", { name: t(first.titleKey) }));

    expect(screen.getByRole("checkbox", { name: t(first.titleKey) })).toBeChecked();
    expect(store().preChecklist[first.id]).toBe(true);
    expect(
      screen.getByText(
        t("umrah.prepare.checklist.ready", { done: 1, total: PRE_UMRAH_CHECKLIST.length })
      )
    ).toBeOnTheScreen();
  });
});
