import { AppLocale } from "@/enums/app";
import { parseScreenshotDeepLink } from "@/screenshot-mode/parseScreenshotDeepLink";
import { SHOT_STEP, encodeShotSteps } from "@/screenshot-mode/shotSteps";

describe("parseScreenshotDeepLink", () => {
  test("parses a valid deep link", () => {
    const result = parseScreenshotDeepLink(
      "nedaa://screenshot/prayer-times?locale=en&seed=makkah-dhuhr-2h14m"
    );
    expect(result).toEqual({
      screen: "prayer-times",
      locale: "en",
      seed: "makkah-dhuhr-2h14m",
      steps: [],
    });
  });

  test("carries a scenario, and refuses an unknown one", () => {
    const link = "nedaa://screenshot/prayer-times?locale=en&seed=today&scenario=";
    expect(parseScreenshotDeepLink(`${link}ramadan-day`)?.scenario).toBe("ramadan-day");
    expect(parseScreenshotDeepLink(`${link}someday`)).toBeNull();
  });

  test("returns null for non-screenshot scheme", () => {
    expect(parseScreenshotDeepLink("nedaa://alarm/ring")).toBeNull();
  });

  test("returns null for unknown screen", () => {
    expect(parseScreenshotDeepLink("nedaa://screenshot/typo?locale=en&seed=x")).toBeNull();
  });

  test("returns null for missing locale", () => {
    expect(parseScreenshotDeepLink("nedaa://screenshot/prayer-times?seed=x")).toBeNull();
  });

  test("returns null for invalid locale", () => {
    expect(parseScreenshotDeepLink("nedaa://screenshot/prayer-times?locale=fr&seed=x")).toBeNull();
  });

  test("parses an optional dark theme", () => {
    const result = parseScreenshotDeepLink(
      "nedaa://screenshot/prayer-times?locale=en&seed=x&theme=dark"
    );
    expect(result?.theme).toBe("dark");
  });

  test("returns null for invalid theme", () => {
    expect(
      parseScreenshotDeepLink("nedaa://screenshot/prayer-times?locale=en&seed=x&theme=sepia")
    ).toBeNull();
  });

  test("parses a settings screen with its theme", () => {
    expect(
      parseScreenshotDeepLink("nedaa://screenshot/settings-hijri?locale=ar&seed=default&theme=dark")
    ).toEqual({
      screen: "settings-hijri",
      locale: "ar",
      seed: "default",
      theme: "dark",
      steps: [],
    });
  });

  test("opens a shot in every locale the app ships", () => {
    for (const locale of Object.values(AppLocale)) {
      expect(
        parseScreenshotDeepLink(`nedaa://screenshot/qibla?locale=${locale}&seed=x`)?.locale
      ).toBe(locale);
    }
  });

  test("carries the capture's token", () => {
    expect(
      parseScreenshotDeepLink("nedaa://screenshot/qibla?locale=ms&seed=x&shot=a1-b2")?.shot
    ).toBe("a1-b2");
  });

  test("returns null for a token with characters outside the id alphabet", () => {
    expect(
      parseScreenshotDeepLink("nedaa://screenshot/qibla?locale=en&seed=x&shot=a/b")
    ).toBeNull();
  });

  test("carries a film's name and its steps", () => {
    const steps = encodeShotSteps([{ do: SHOT_STEP.WAIT, ms: 500 }, { do: SHOT_STEP.NEXT_PAGE }]);
    const url = `nedaa://screenshot/quran?locale=en&seed=x&shot=t1&id=page-turn&steps=${encodeURIComponent(steps)}`;
    const link = parseScreenshotDeepLink(url);
    expect(link?.id).toBe("page-turn");
    expect(link?.steps).toEqual([{ do: SHOT_STEP.WAIT, ms: 500 }, { do: SHOT_STEP.NEXT_PAGE }]);
  });

  test("returns null for a film with no token to report its stages under", () => {
    const steps = encodeURIComponent(encodeShotSteps([{ do: SHOT_STEP.RUN_CLOCK }]));
    const url = `nedaa://screenshot/prayer-times?locale=en&seed=x&steps=${steps}`;
    expect(parseScreenshotDeepLink(url)).toBeNull();
  });

  test("gives a still no steps", () => {
    expect(parseScreenshotDeepLink("nedaa://screenshot/qibla?locale=en&seed=x")?.steps).toEqual([]);
  });

  test("returns null for a link with a malformed step", () => {
    const steps = encodeURIComponent(JSON.stringify([{ do: "tap" }]));
    expect(
      parseScreenshotDeepLink(`nedaa://screenshot/qibla?locale=en&seed=x&steps=${steps}`)
    ).toBeNull();
  });
});
