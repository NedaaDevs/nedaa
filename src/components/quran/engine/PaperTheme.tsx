import type { ReactNode } from "react";

import { BrightnessTheme } from "@/components/ui/brightness-theme";
import { isDarkPaper } from "@/constants/Quran";
import type { QuranThemeType } from "@/enums/quran";

/**
 * Draws what sits over the page in the page's own scheme, not the phone's:
 * dark text on light paper, light text on Night.
 */
export const PaperTheme = ({
  quranTheme,
  children,
}: {
  quranTheme: QuranThemeType;
  children: ReactNode;
}) => <BrightnessTheme dark={isDarkPaper(quranTheme)}>{children}</BrightnessTheme>;

/** The paper's scheme while the engine paints one; the phone's otherwise. */
export const EnginePaperTheme = ({
  paper,
  children,
}: {
  paper: QuranThemeType | null;
  children: ReactNode;
}) => (paper === null ? children : <PaperTheme quranTheme={paper}>{children}</PaperTheme>);
