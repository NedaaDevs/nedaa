import { ExpoInstallSourceModule } from "expo-foss-platform";

import { F_DROID_CLIENTS } from "@/constants/UpdateCheck";
import { isFossBuild } from "@/utils/androidVariant";
import { offersUpdateCheck } from "@/utils/updateCheckOffered";

jest.mock("@/utils/androidVariant", () => ({ isFossBuild: jest.fn() }));
jest.mock("expo-foss-platform", () => ({
  ExpoInstallSourceModule: { installerPackageName: jest.fn() },
}));

const foss = jest.mocked(isFossBuild);
const installer = jest.mocked(ExpoInstallSourceModule.installerPackageName);

beforeEach(() => {
  foss.mockReturnValue(true);
  installer.mockReset().mockReturnValue(null);
});

it("offers the check in a foss build installed by hand", () => {
  expect(offersUpdateCheck()).toBe(true);
});

it("offers it when a browser or file manager installed the app", () => {
  installer.mockReturnValue("com.android.packageinstaller");
  expect(offersUpdateCheck()).toBe(true);
});

it.each(["org.fdroid.fdroid", ...F_DROID_CLIENTS])("leaves updates to %s", (client) => {
  installer.mockReturnValue(client);
  expect(offersUpdateCheck()).toBe(false);
});

it("offers nothing in any other build, and does not ask who installed it", () => {
  foss.mockReturnValue(false);
  expect(offersUpdateCheck()).toBe(false);
  expect(installer).not.toHaveBeenCalled();
});

it("offers the check when the installer can't be read", () => {
  installer.mockImplementation(() => {
    throw new Error("no package");
  });
  expect(offersUpdateCheck()).toBe(true);
});
