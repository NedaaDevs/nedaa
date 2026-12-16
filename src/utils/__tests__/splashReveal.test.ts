import { PHASE } from "@/constants/Phase";
import { UPGRADE_PATH_STATE } from "@/constants/UpgradePath";
import { softEdgeImage, splashRevealPlays, type SplashLaunch } from "@/utils/splashReveal";

/** A tap on the app's icon, with the day's times already stored. */
const ICON_LAUNCH: SplashLaunch = {
  coldStart: true,
  inBackground: false,
  fromIcon: true,
  reduceMotion: false,
  phase: PHASE.DAY,
  isFirstRun: false,
  upgradePath: UPGRADE_PATH_STATE.DONE,
  screenshotMode: false,
};

describe("splashRevealPlays", () => {
  it("plays for a cold start from the icon", () => {
    expect(splashRevealPlays(ICON_LAUNCH)).toBe(true);
  });

  it.each<[string, Partial<SplashLaunch>]>([
    ["a return to a live app", { coldStart: false }],
    ["a start in the background", { inBackground: true }],
    ["an alert, a widget or a link", { fromIcon: false }],
    ["Reduce Motion", { reduceMotion: true }],
    ["a Reduce Motion setting not read yet", { reduceMotion: undefined }],
    ["a sky not known yet", { phase: undefined }],
    ["the first run", { isFirstRun: true }],
    ["the upgrade path", { upgradePath: UPGRADE_PATH_STATE.PENDING }],
    ["an upgrade path taken up again", { upgradePath: UPGRADE_PATH_STATE.RESUMED }],
    ["a store screenshot run", { screenshotMode: true }],
  ])("stays still for %s", (_name, change) => {
    expect(splashRevealPlays({ ...ICON_LAUNCH, ...change })).toBe(false);
  });
});

describe("softEdgeImage", () => {
  it("is solid to the edge and clear at its end", () => {
    const image = softEdgeImage("#D8EBF6", 800, 400);

    expect(image).toMatch(/^linear-gradient\(180deg, #D8EBF6FF 800px, /);
    expect(image).toMatch(/#D8EBF600 1200px\)$/);
  });

  it("eases both ends, so the edge shows no band", () => {
    const alphas = [...softEdgeImage("#D8EBF6", 0, 80).matchAll(/#D8EBF6(..) /g)].map(([, hex]) =>
      parseInt(hex, 16)
    );
    const drops = alphas.slice(1).map((alpha, i) => alphas[i] - alpha);
    const middle = Math.max(...drops);

    expect(drops.every((drop) => drop > 0)).toBe(true);
    expect(drops[0]).toBeLessThan(middle / 2);
    expect(drops[drops.length - 1]).toBeLessThan(middle / 2);
  });
});
