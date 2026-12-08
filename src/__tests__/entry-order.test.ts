import { readFileSync } from "node:fs";
import { join } from "node:path";

import { specifiersOf } from "@/test-helpers/ast";
import { REPO_ROOT } from "@/test-helpers/routeTree";

const FIRST_VERSION_AT_LAUNCH = "@/services/firstVersionAtLaunch";
const ENTRY_FILE = "index.js";

describe("bundle entry", () => {
  it("is the file this suite checks", () => {
    const { main } = JSON.parse(readFileSync(join(REPO_ROOT, "package.json"), "utf8"));
    expect(main).toBe(ENTRY_FILE);
  });

  it("evaluates the first-version record before any other module", () => {
    const entry = readFileSync(join(REPO_ROOT, ENTRY_FILE), "utf8");
    expect(specifiersOf(ENTRY_FILE, entry)[0]).toBe(FIRST_VERSION_AT_LAUNCH);
  });
});
