import { isDarkPaper, ORNAMENT_INKS, QURAN_THEME_COLORS } from "@/constants/Quran";
import { OrnamentSlot, QuranTheme } from "@/enums/quran";
import { EngineScheme, PageTone } from "@/enums/quranReader";
import { engineLookFor, engineThemeFor, legacyThemeFor, NIGHT_PAPER } from "@/utils/engineTheme";

const LIGHT_THEMES = Object.values(QuranTheme).filter((theme) => !isDarkPaper(theme));

describe("engineThemeFor", () => {
  it.each(LIGHT_THEMES)("draws %s on today's paper of that theme", (legacy) => {
    const t = engineThemeFor(engineLookFor(legacy));
    expect(t.paperColor).toBe(QURAN_THEME_COLORS[legacy].background);
    expect(t.ornamentInk).toBe(ORNAMENT_INKS[OrnamentSlot.SEPIA]);
    expect(t.theme.ayahNumber).toBe(t.defaultInk);
    expect(t.theme.ayahMark).toBe(t.ornamentInk);
  });

  it("gives each light page colour its own paper and an ink apart from it", () => {
    const looks = Object.values(PageTone).map((tone) =>
      engineThemeFor({ tone, scheme: EngineScheme.LIGHT })
    );
    expect(new Set(looks.map((t) => t.paperColor)).size).toBe(looks.length);
    for (const t of looks) expect(t.defaultInk).not.toBe(t.paperColor);
  });

  it.each(Object.values(PageTone))("draws %s on Night paper in dark", (tone) => {
    const t = engineThemeFor({ tone, scheme: EngineScheme.DARK });
    expect(t.paperColor).toBe(NIGHT_PAPER);
    expect(t.defaultInk).not.toBe(NIGHT_PAPER);
    expect(t.ornamentInk).toBe(ORNAMENT_INKS[OrnamentSlot.DARK]);
  });
});

describe("engine look from today's reader theme", () => {
  it.each([
    [QuranTheme.NEDAA_LIGHT, PageTone.NEDAA, EngineScheme.LIGHT],
    [QuranTheme.LIGHT, PageTone.WHITE, EngineScheme.LIGHT],
    [QuranTheme.SEPIA, PageTone.SEPIA, EngineScheme.LIGHT],
    [QuranTheme.NEDAA_DARK, PageTone.NEDAA, EngineScheme.DARK],
    [QuranTheme.DARK, PageTone.NEDAA, EngineScheme.DARK],
  ] as const)("reads %s as %s in %s", (legacy, tone, scheme) => {
    expect(engineLookFor(legacy)).toEqual({ tone, scheme });
  });

  it("maps every engine look back to the holder art of the same paper", () => {
    for (const legacy of Object.values(QuranTheme)) {
      const back = legacyThemeFor(engineLookFor(legacy));
      expect(isDarkPaper(back)).toBe(isDarkPaper(legacy));
    }
  });
});
