import { readFileSync } from "node:fs";
import { join } from "node:path";

it("derives the gate states additively from QuranDbReadyState", () => {
  const source = readFileSync(join(__dirname, "../QuranDbGate.tsx"), "utf8");

  expect(source).toMatch(
    /state:\s*typeof QuranDbReadyState\.LOADING\s*\|\s*typeof QuranDbReadyState\.ERROR;/
  );
  expect(source).toMatch(/state === QuranDbReadyState\.LOADING/);
});
