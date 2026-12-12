import { BookOpen, Ellipsis, House } from "lucide-react-native";

import type { IconProps } from "@/components/ui/icon";
import { SubhaGlyph } from "@/components/ui/icon/SubhaGlyph";
import { OpeningTab, type OpeningTabValue } from "@/enums/app";

/** Each bar tab's glyph by route name. */
const TAB_ICON = {
  [OpeningTab.HOME]: House,
  [OpeningTab.QURAN]: BookOpen,
  [OpeningTab.ATHKAR]: SubhaGlyph,
  [OpeningTab.TOOLS]: Ellipsis,
} as const satisfies Record<OpeningTabValue, IconProps["as"]>;

/** A bar tab's glyph, by its route name. */
export const tabIcon = (name: OpeningTabValue): IconProps["as"] => TAB_ICON[name];
