import { readdirSync } from "node:fs";
import { join } from "node:path";

import { APP_ROUTE_NAMES } from "@/constants/AppRoutes";

const APP_DIR = join(__dirname, "../../app");

// A group `(x)` or a parameter `[x]` is a pattern, so only plain names count.
const PLAIN_NAME = /^[^([]/;
const NOT_A_ROUTE = new Set(["__tests__", "_layout", "index"]);

const routeNames = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const name = entry.name.replace(/\.tsx$/, "");
    if (NOT_A_ROUTE.has(name) || (entry.isFile() && !entry.name.endsWith(".tsx"))) return [];
    const own = PLAIN_NAME.test(name) ? [name] : [];
    return entry.isDirectory() ? [...own, ...routeNames(join(dir, entry.name))] : own;
  });

it("lists every plain route name under src/app, and only those", () => {
  expect([...APP_ROUTE_NAMES].sort()).toEqual([...new Set(routeNames(APP_DIR))].sort());
});
