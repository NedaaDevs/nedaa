// First: expo-router's testing library re-mocks Reanimated as it loads, and the
// screen must bind to the mock below, not to its empty one.
import AcknowledgementsScreen from "@/app/settings/acknowledgements";
import { userEvent } from "@testing-library/react-native";
import { renderRouter, screen } from "expo-router/testing-library";
import * as WebBrowser from "expo-web-browser";

import { CONTRIBUTORS, CREDIT_SECTIONS } from "@/constants/Acknowledgements";
import { SKY_PART } from "@/components/ui/sky-background";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import { AppLocale } from "@/enums/app";
import i18n from "@/localization/i18n";
import { useAppStore } from "@/stores/app";
import { normalizeRoutePath } from "@/test-helpers/routeTree";
import { ThemeProvider } from "@/test-helpers/theme";

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("expo-web-browser", () => ({ openBrowserAsync: jest.fn().mockResolvedValue({}) }));

const t = i18n.t.bind(i18n);
const ALL_CREDITS = CREDIT_SECTIONS.flatMap(({ credits }) => credits);
const ALL_LINKS = ALL_CREDITS.flatMap(({ links }) => links);

const renderAcknowledgements = () =>
  renderRouter(
    {
      [BACK_DESTINATION.SETTINGS_ACKNOWLEDGEMENTS.route]: () => <AcknowledgementsScreen />,
      [BACK_DESTINATION.SETTINGS_FEEDBACK.route]: () => null,
    },
    {
      initialUrl: BACK_DESTINATION.SETTINGS_ACKNOWLEDGEMENTS.href,
      wrapper: ({ children }) => <ThemeProvider>{children}</ThemeProvider>,
    }
  );

const invite = () =>
  screen.getByRole("button", {
    name: t("a11y.join", {
      first: t("settings.acknowledgements.contribute.cta"),
      second: t("settings.acknowledgements.contribute.body"),
    }),
  });

describe("Acknowledgements", () => {
  beforeEach(() => {
    useAppStore.setState({ locale: AppLocale.EN });
    jest.mocked(WebBrowser.openBrowserAsync).mockClear();
  });

  it("draws the sky under the screen", async () => {
    await renderAcknowledgements();

    const sky = screen.getAllByTestId(SKY_PART.CANVAS, { includeHiddenElements: true });
    expect(sky).toHaveLength(1);
  });

  it("heads the screen with its name and its thanks", async () => {
    await renderAcknowledgements();

    expect(
      screen.getByRole("header", { name: t("settings.acknowledgements.title") })
    ).toBeOnTheScreen();
    expect(screen.getByText(t("settings.acknowledgements.thanks"))).toBeOnTheScreen();
  });

  // A reader moves between the groups by their headings.
  it.each([
    ...CREDIT_SECTIONS.map(({ titleKey }) => titleKey),
    "settings.acknowledgements.contributors.title",
  ])("heads the %s section", async (key) => {
    await renderAcknowledgements();

    expect(screen.getByRole("header", { name: t(key) })).toBeOnTheScreen();
  });

  it.each(ALL_CREDITS.map(({ titleKey, bodyKey }) => [titleKey, bodyKey]))(
    "titles the %s credit and gives its text in full",
    async (titleKey, bodyKey) => {
      await renderAcknowledgements();

      expect(screen.getByRole("header", { name: t(titleKey) })).toBeOnTheScreen();
      expect(screen.getByText(t(bodyKey))).toBeOnTheScreen();
    }
  );

  it("names each source's site as a link that says where it goes", async () => {
    await renderAcknowledgements();

    for (const { label } of ALL_LINKS) {
      const link = screen.getByRole("link", { name: label });
      expect(link.props.accessibilityHint).toBe(
        t("a11y.acknowledgements.openLink", { name: label })
      );
    }
  });

  it.each(ALL_LINKS.map(({ label, href }) => [label, href]))(
    "opens %s in the in-app browser",
    async (label, href) => {
      await renderAcknowledgements();

      await userEvent.press(screen.getByRole("link", { name: label }));

      expect(WebBrowser.openBrowserAsync).toHaveBeenCalledWith(href);
    }
  );

  // Each person is one element: their name, then what they gave.
  it.each(
    CONTRIBUTORS.flatMap(({ titleKey, entries }) =>
      entries.map((entry) => [entry.name, titleKey, entry] as const)
    )
  )("credits %s with their contribution", async (name, titleKey, entry) => {
    await renderAcknowledgements();

    const detail = entry.detailKey ? t(entry.detailKey) : entry.detail;
    const contribution = detail
      ? t("a11y.join", { first: t(titleKey), second: detail })
      : t(titleKey);
    expect(
      screen.getByLabelText(t("a11y.join", { first: name, second: contribution }))
    ).toBeOnTheScreen();
  });

  it("invites a contribution with a button", async () => {
    await renderAcknowledgements();

    expect(invite().props.accessibilityHint).toBe(t("a11y.acknowledgements.contribute"));
  });

  it("opens the feedback screen from its invite", async () => {
    const opened = await renderAcknowledgements();

    await userEvent.press(invite());

    expect(opened.getPathname()).toBe(normalizeRoutePath(BACK_DESTINATION.SETTINGS_FEEDBACK.href));
  });
});
