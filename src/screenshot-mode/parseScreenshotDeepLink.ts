import { z } from "zod";
import { APP_SCHEME, RETIRED_APP_SCHEME } from "@/constants/App";
import {
  SCREENSHOT_SCREENS,
  SCREENSHOT_THEMES,
  SCREENSHOT_TOKEN_PATTERN,
  SCREENSHOT_SCENARIO,
} from "@/constants/Screenshot";
import { AppLocale } from "@/enums/app";
import { decodeShotSteps, shotStepSchema } from "@/screenshot-mode/shotSteps";

const schema = z
  .object({
    screen: z.enum(SCREENSHOT_SCREENS),
    locale: z.enum(AppLocale),
    seed: z.string().min(1),
    theme: z.enum(SCREENSHOT_THEMES).optional(),
    // The day, city and clock the shot is set in; none keeps the presets' own.
    scenario: z.enum(SCREENSHOT_SCENARIO).optional(),
    // The capture tool's id for this shot; the ready signal echoes it.
    shot: z.string().regex(SCREENSHOT_TOKEN_PATTERN).optional(),
    // A film's name, for errors, and what the app does once the screen is ready.
    id: z.string().regex(SCREENSHOT_TOKEN_PATTERN).optional(),
    steps: z.array(shotStepSchema),
  })
  // A film reports its stages under the shot's token, so it needs one.
  .refine((link) => link.steps.length === 0 || link.shot !== undefined, {
    message: "a shot with steps needs a token",
  });

// The schemes the app registers for its own links.
const ACCEPTED_PROTOCOLS = new Set([APP_SCHEME, RETIRED_APP_SCHEME].map((scheme) => `${scheme}:`));

export type ScreenshotDeepLink = z.infer<typeof schema>;

export function parseScreenshotDeepLink(url: string): ScreenshotDeepLink | null {
  try {
    const parsed = new URL(url);
    if (!ACCEPTED_PROTOCOLS.has(parsed.protocol)) return null;
    if (parsed.hostname !== "screenshot") return null;
    const screen = parsed.pathname.replace(/^\//, "");
    const locale = parsed.searchParams.get("locale");
    const seed = parsed.searchParams.get("seed");
    const theme = parsed.searchParams.get("theme") ?? undefined;
    const scenario = parsed.searchParams.get("scenario") ?? undefined;
    const shot = parsed.searchParams.get("shot") ?? undefined;
    const id = parsed.searchParams.get("id") ?? undefined;
    const steps = decodeShotSteps(parsed.searchParams.get("steps"));
    const result = schema.safeParse({ screen, locale, seed, theme, scenario, shot, id, steps });
    return result.success ? result.data : null;
  } catch {
    return null;
  }
}
