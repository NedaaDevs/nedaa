import { endColdStart, isColdStart } from "@/utils/coldStart";

it("is cold until the first screen has shown, then never again", () => {
  expect(isColdStart()).toBe(true);
  endColdStart();
  expect(isColdStart()).toBe(false);
});
