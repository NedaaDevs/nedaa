import { readFileSync } from "node:fs";
import { join } from "node:path";

import { z } from "zod";

import { REPO_ROOT } from "@/test-helpers/routeTree";

// gorhom's bottom sheet ships three builds; the patch edits each one.

const PACKAGE = join(REPO_ROOT, "node_modules", "@gorhom", "bottom-sheet");

const Manifest = z.object({
  main: z.string(),
  module: z.string(),
  "react-native": z.string(),
});

/** The folder each entry point loads from, with its files' extension. */
export const BUILDS = [
  { entry: "main", dir: "lib/commonjs", ext: "js" },
  { entry: "module", dir: "lib/module", ext: "js" },
  { entry: "react-native", dir: "src", ext: "tsx" },
] as const;

/** The entry points gorhom's package.json names. */
export const readManifest = () =>
  Manifest.parse(JSON.parse(readFileSync(join(PACKAGE, "package.json"), "utf8")));

/** A file under a build's components folder, e.g. `bottomSheet/BottomSheet.js`. */
export const readBuild = (dir: string, file: string) =>
  readFileSync(join(PACKAGE, dir, "components", file), "utf8");
