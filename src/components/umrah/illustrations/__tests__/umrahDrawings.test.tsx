import { screen } from "@testing-library/react-native";

import { HairFingertip } from "@/components/umrah/illustrations/HairFingertip";
import { HairHeads } from "@/components/umrah/illustrations/HairHeads";
import { Idtiba } from "@/components/umrah/illustrations/Idtiba";
import { KaabaPlan } from "@/components/umrah/illustrations/KaabaPlan";
import { Masa } from "@/components/umrah/illustrations/Masa";
import { UmrahStepDrawing } from "@/components/umrah/UmrahStepDrawing";
import { SAI_DIRECTION, UMRAH_AUDIENCE, UMRAH_STEP_CONTENT, type Gender } from "@/enums/umrah";
import i18n from "@/localization/i18n";
import { renderWithTheme } from "@/test-helpers/theme";

const t = i18n.t.bind(i18n);

/** How far across the drawing a numbered key sits, in percent. */
const badgeLeft = (n: number) =>
  parseFloat(String(screen.getByTestId(`umrah-drawing-badge-${n}`).props.style.left));

describe("the drawings a screen reader hears", () => {
  it("speaks the Kaaba plan as one image", async () => {
    await renderWithTheme(<KaabaPlan />);

    expect(screen.getByRole("image", { name: t("a11y.umrah.drawing.kaaba") })).toBeOnTheScreen();
  });

  it("speaks the fingertip drawing as one image", async () => {
    await renderWithTheme(<HairFingertip />);

    expect(
      screen.getByRole("image", { name: t("a11y.umrah.drawing.fingertip") })
    ).toBeOnTheScreen();
  });

  it.each<[string, Gender | null, string]>([
    ["a man", UMRAH_AUDIENCE.MAN, "a11y.umrah.drawing.masaMen"],
    ["both", UMRAH_AUDIENCE.BOTH, "a11y.umrah.drawing.masaMen"],
    ["a woman", UMRAH_AUDIENCE.WOMAN, "a11y.umrah.drawing.masa"],
  ])("speaks the Mas'a for %s with its own label", async (_, audience, key) => {
    await renderWithTheme(<Masa audience={audience} />);

    expect(screen.getByRole("image", { name: t(key) })).toBeOnTheScreen();
  });
});

describe("the drawings a screen reader skips", () => {
  it.each([
    ["Idtiba", <Idtiba key="idtiba" />, "umrah-drawing-idtiba"],
    ["the heads", <HairHeads key="heads" />, "umrah-drawing-heads"],
  ])("hides %s, which the text beside it already says", async (_, drawing, testID) => {
    await renderWithTheme(drawing);

    expect(screen.queryByTestId(testID)).toBeNull();
    expect(screen.getByTestId(testID, { includeHiddenElements: true })).toBeTruthy();
    expect(screen.queryByRole("image")).toBeNull();
  });
});

describe("the Mas'a", () => {
  it("puts Safa at the start of the line in English", async () => {
    await renderWithTheme(<Masa audience={UMRAH_AUDIENCE.WOMAN} />);

    expect(badgeLeft(1)).toBeLessThan(badgeLeft(2));
  });

  it("puts Safa at the start of the line in Arabic, on the right", async () => {
    await renderWithTheme(<Masa audience={UMRAH_AUDIENCE.WOMAN} />, { isRTL: true });

    expect(badgeLeft(1)).toBeGreaterThan(badgeLeft(2));
  });

  it("mirrors the track itself in Arabic, and only in Arabic", async () => {
    await renderWithTheme(<Masa audience={UMRAH_AUDIENCE.MAN} />);
    const ltr = screen.getByTestId("umrah-masa-track").props;
    await screen.unmount();
    await renderWithTheme(<Masa audience={UMRAH_AUDIENCE.MAN} />, { isRTL: true });
    const rtl = screen.getByTestId("umrah-masa-track").props;

    expect(ltr.matrix).toEqual([1, 0, 0, 1, 0, 0]);
    expect(rtl.matrix).toEqual([-1, 0, 0, 1, 320, 0]);
  });

  it.each<[string, Gender | null, boolean]>([
    ["a man", UMRAH_AUDIENCE.MAN, true],
    ["both", UMRAH_AUDIENCE.BOTH, true],
    ["a woman", UMRAH_AUDIENCE.WOMAN, false],
  ])("draws the green markers for %s: %s", async (_, audience, shown) => {
    await renderWithTheme(<Masa audience={audience} />);

    const markers = screen.queryByTestId("umrah-masa-markers", { includeHiddenElements: true });
    expect(markers !== null).toBe(shown);
    // Safa, the markers, Marwa: three keys with the markers, two without.
    expect(screen.queryByTestId("umrah-drawing-badge-3") !== null).toBe(shown);
  });
});

describe("the Mas'a on one lap", () => {
  const hidden = { includeHiddenElements: true };

  it.each([
    [SAI_DIRECTION.SAFA_TO_MARWA, "umrah.safaToMarwa", "umrah-masa-to-marwa", "umrah-masa-to-safa"],
    [SAI_DIRECTION.MARWA_TO_SAFA, "umrah.marwaToSafa", "umrah-masa-to-safa", "umrah-masa-to-marwa"],
  ])("names the way %s and points one arrow along it", async (way, name, shown, gone) => {
    await renderWithTheme(<Masa audience={UMRAH_AUDIENCE.MAN} toward={way} />);

    expect(screen.getByRole("image", { name: t(name) })).toBeOnTheScreen();
    expect(screen.getByTestId(shown, hidden)).toBeTruthy();
    expect(screen.queryByTestId(gone, hidden)).toBeNull();
  });

  // The hills are named under the track, so the numbered keys go.
  it("names the two hills in words, not numbered keys", async () => {
    await renderWithTheme(
      <Masa audience={UMRAH_AUDIENCE.MAN} toward={SAI_DIRECTION.SAFA_TO_MARWA} />
    );

    expect(screen.getByText(t("umrah.safa"), hidden)).toBeTruthy();
    expect(screen.getByText(t("umrah.marwa"), hidden)).toBeTruthy();
    expect(screen.queryByTestId("umrah-drawing-badge-1")).toBeNull();
  });
});

describe("the Kaaba plan", () => {
  it("keeps its frame left to right in Arabic, so the map never mirrors", async () => {
    await renderWithTheme(<KaabaPlan />, { isRTL: true });

    expect(screen.getByTestId("umrah-drawing-kaaba")).toHaveStyle({ direction: "ltr" });
    // The Black Stone's badge stays at 186 of 200, on the east corner.
    expect(badgeLeft(1)).toBe(93);
  });
});

describe("a drawing's size", () => {
  const ALL = { includeHiddenElements: true } as const;

  it.each([
    ["the Mas'a", <Masa key="masa" audience={UMRAH_AUDIENCE.MAN} />, "masa", 296, 320 / 96],
    ["the Kaaba plan", <KaabaPlan key="kaaba" />, "kaaba", 196, 1],
    ["Idtiba", <Idtiba key="idtiba" />, "idtiba", 92, 100 / 106],
    ["the heads", <HairHeads key="heads" />, "heads", 180, 200 / 104],
    ["the fingertip", <HairFingertip key="tip" />, "fingertip", 180, 200 / 112],
  ])("fills a narrow column and caps both sides at %s's own size", async (_, d, name, w, ratio) => {
    await renderWithTheme(d);

    // Both caps hold the ratio, so a shrunk drawing has no empty bands.
    expect(screen.getByTestId(`umrah-drawing-${name}`, ALL)).toHaveStyle({
      width: "100%",
      maxWidth: w,
      maxHeight: w / ratio,
      aspectRatio: ratio,
    });
  });
});

describe("the step drawing", () => {
  it.each([UMRAH_STEP_CONTENT.MIQAT, UMRAH_STEP_CONTENT.GARMENTS, UMRAH_STEP_CONTENT.OPEN_DUA])(
    "draws nothing for %s, which the step body shows itself",
    async (content) => {
      await renderWithTheme(<UmrahStepDrawing content={content} audience={UMRAH_AUDIENCE.MAN} />);

      const drawings = screen.queryAllByTestId(/^umrah-drawing-/, { includeHiddenElements: true });
      expect(drawings).toHaveLength(0);
    }
  );
});

describe("the drawings' words", () => {
  it.each(["en", "ar"])("say Raml as the lap line does, in %s", (lng) => {
    const tl = i18n.getFixedT(lng);

    expect(tl("a11y.umrah.drawing.masaMen")).toContain(tl("umrah.steps.sai.lap.pace"));
  });

  it("names the corner Rukn Yamani first, as the Tawaf lap line does", () => {
    const en = i18n.getFixedT("en");

    expect(en("umrah.drawing.kaaba.yemeni")).toMatch(/^Rukn Yamani/);
    expect(en("a11y.umrah.drawing.kaaba")).toContain("Rukn Yamani");
  });
});
