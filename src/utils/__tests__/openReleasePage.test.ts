import { Linking } from "react-native";

import { openReleasePage } from "@/utils/openReleasePage";

jest.mock("@/utils/appLogger", () => ({ AppLogger: { create: () => ({ e: jest.fn() }) } }));

const PAGE = "https://github.com/nedaa-app/nedaa/releases/tag/v3.1.0";
let openURL: jest.SpiedFunction<typeof Linking.openURL>;

beforeEach(() => {
  jest.clearAllMocks();
  openURL = jest.spyOn(Linking, "openURL").mockResolvedValue(undefined);
});
afterEach(() => jest.restoreAllMocks());

it("opens a release page", async () => {
  await openReleasePage(PAGE);
  expect(openURL).toHaveBeenCalledWith(PAGE);
});

it("leaves any other address alone", async () => {
  await openReleasePage("https://example.org/v3.1.0");
  expect(openURL).not.toHaveBeenCalled();
});

it("settles when no browser can open the page", async () => {
  openURL.mockRejectedValue(new Error("no browser"));
  await expect(openReleasePage(PAGE)).resolves.toBeUndefined();
});
