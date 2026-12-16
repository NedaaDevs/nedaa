import { execFileSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { join, relative, sep } from "node:path";

/**
 * The Expo Router tree, read from disk: a route is a file, so the filesystem is
 * the only authority on which paths exist. Shared, so the rules for groups,
 * index files and framework files are stated once.
 *
 * Outside `__tests__` because jest collects every file under there as a suite.
 */

export const REPO_ROOT = join(__dirname, "..", "..");
export const ROUTES_DIR = join(REPO_ROOT, "src", "app");

/** Generated, vendored or derived trees. Their contents are not the contract. */
export const SKIPPED_DIRECTORIES = new Set([
  "build",
  "Pods",
  "node_modules",
  ".gradle",
  ".cxx",
  "DerivedData",
  "xcuserdata",
]);

/** `value` as a pattern that matches it literally. */
export const escapeForRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export const walkFiles = (directory: string): string[] => {
  const entries = readdirSync(directory, { withFileTypes: true });
  return entries.flatMap((entry) => {
    const full = join(directory, entry.name);
    if (entry.isDirectory()) {
      return SKIPPED_DIRECTORIES.has(entry.name) ? [] : walkFiles(full);
    }
    return entry.isFile() ? [full] : [];
  });
};

/**
 * The files git tracks under `roots`, as posix paths from the repo root, so a
 * local scratch file cannot fail a test that passes in CI.
 */
export const trackedFiles = (roots: readonly string[]) =>
  execFileSync("git", ["ls-files", "-z", "--", ...roots], { cwd: REPO_ROOT, encoding: "utf8" })
    .split("\0")
    .filter((path) => path !== "" && existsSync(join(REPO_ROOT, path)));

/** Folders under `src` that hold tests and their helpers, not the app. */
const TEST_DIRECTORIES = ["__tests__", "test-helpers"];

/** The app's files under `src`, as posix paths from the repo root. */
export const appSourceFiles = () =>
  walkFiles(join(REPO_ROOT, "src"))
    .map((path) => relative(REPO_ROOT, path).split(sep))
    .filter((parts) => !parts.some((part) => TEST_DIRECTORIES.includes(part)))
    .map((parts) => parts.join("/"));

const ROUTE_FILE = /\.(tsx|ts|jsx|js)$/;

/** The file name Expo Router reads as its folder's own route. */
const INDEX_SEGMENT = "index";

const GROUP_SEGMENT = /^\(.*\)$/;

/**
 * A route is any file that is not a layout (`_layout`), a framework file (`+…`)
 * or a declaration. A link landing only on `+not-found` is a broken link.
 */
const isRouteFile = (name: string) =>
  ROUTE_FILE.test(name) &&
  !name.endsWith(".d.ts") &&
  !/\.(test|spec)\.[jt]sx?$/.test(name) &&
  !name.startsWith("_") &&
  !name.startsWith("+");

/** The file's path under the routes root, extension dropped: its route's name. */
const toRouteName = (relativeFile: string) =>
  relativeFile.split(sep).join("/").replace(ROUTE_FILE, "");

/** Groups `(tabs)` vanish from the URL, a trailing `index` collapses, `.tsx` drops. */
const toRoutePath = (relativeFile: string) => {
  const segments = toRouteName(relativeFile)
    .split("/")
    .filter((segment) => !GROUP_SEGMENT.test(segment));
  if (segments.at(-1) === INDEX_SEGMENT) segments.pop();
  return `/${segments.join("/")}`.replace(/\/$/, "") || "/";
};

/** `[id]` matches one segment, `[...rest]` matches the remainder. */
const toRouteMatcher = (routePath: string) =>
  new RegExp(
    `^${routePath
      .split("/")
      .map((segment) => {
        if (/^\[\.\.\..+\]$/.test(segment)) return ".*";
        if (/^\[.+\]$/.test(segment)) return "[^/]+";
        return escapeForRegExp(segment);
      })
      .join("/")}$`
  );

export type Route = {
  file: string;
  routePath: string;
  matcher: RegExp;
  /** The name the file's navigator gives it, as `BACK_DESTINATION` spells it. */
  name: string;
};

export const readRoutes = (): Route[] =>
  walkFiles(ROUTES_DIR)
    .filter((path) => isRouteFile(path.split(sep)[path.split(sep).length - 1]))
    .filter((path) => !path.split(sep).includes("__tests__"))
    .map((path) => {
      const file = relative(REPO_ROOT, path).split(sep).join("/");
      const routeFile = relative(ROUTES_DIR, path);
      const routePath = toRoutePath(routeFile);
      return {
        file,
        routePath,
        matcher: toRouteMatcher(routePath),
        name: toRouteName(routeFile),
      };
    });

/** `/(tabs)/athkar` and `/athkar` address the same file; query and trailing slash drop. */
export const normalizeRoutePath = (path: string) => {
  const withoutQuery = path.split(/[?#]/)[0];
  const segments = withoutQuery
    .split("/")
    .filter((segment) => segment !== "" && !GROUP_SEGMENT.test(segment));
  return `/${segments.join("/")}`.replace(/\/$/, "") || "/";
};

export const resolvesToRoute = (routes: Route[], path: string): boolean =>
  routes.some((route) => route.matcher.test(normalizeRoutePath(path)));
