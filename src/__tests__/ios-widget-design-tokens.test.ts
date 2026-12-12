import { readFileSync } from "node:fs";
import { join } from "node:path";

import { REPO_ROOT } from "@/test-helpers/routeTree";

import { renderWidgetTokens, rgba, WIDGET_TOKENS_PATH } from "../../scripts/widget-design-tokens";

describe("widget design tokens", () => {
  // The design-system package is the one source; regenerate with the script.
  it("match the design-system package", () => {
    expect(readFileSync(join(REPO_ROOT, WIDGET_TOKENS_PATH), "utf8")).toBe(renderWidgetTokens());
  });

  it.each([
    ["#081D36", "0x081D36FF"],
    ["#e7f9ff75", "0xE7F9FF75"],
  ])("writes %s as %s", (hex, literal) => {
    expect(rgba(hex)).toBe(literal);
  });

  it("refuses a colour it cannot read", () => {
    expect(() => rgba("rgb(0,0,0)")).toThrow();
  });
});
