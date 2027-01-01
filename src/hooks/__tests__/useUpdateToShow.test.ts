import { renderHook } from "@testing-library/react-native";

import { useUpdateToShow } from "@/hooks/useUpdateToShow";
import { useUpdateCheckStore } from "@/stores/updateCheck";
import { appVersion } from "@/utils/appVersion";
import { offersUpdateCheck } from "@/utils/updateCheckOffered";
import { REPOSITORY_URL } from "@/constants/UpdateCheck";

jest.mock("@/utils/appVersion", () => ({ appVersion: jest.fn() }));
jest.mock("@/utils/updateCheckOffered", () => ({ offersUpdateCheck: jest.fn() }));

const RELEASE = { version: "3.10.0", url: `${REPOSITORY_URL}releases/tag/v3.10.0` };

beforeEach(() => {
  jest.mocked(appVersion).mockReturnValue("3.9.0");
  jest.mocked(offersUpdateCheck).mockReturnValue(true);
  useUpdateCheckStore.setState({ ...useUpdateCheckStore.getInitialState(), latest: RELEASE }, true);
});

describe("useUpdateToShow", () => {
  it("brings up a newer release", async () => {
    const { result } = await renderHook(() => useUpdateToShow());
    expect(result.current).toEqual(RELEASE);
  });

  it("brings up nothing once that version is skipped", async () => {
    useUpdateCheckStore.getState().dismiss(RELEASE.version);
    const { result } = await renderHook(() => useUpdateToShow());
    expect(result.current).toBeNull();
  });

  it("brings up nothing in an install that no longer looks for updates", async () => {
    jest.mocked(offersUpdateCheck).mockReturnValue(false);
    const { result } = await renderHook(() => useUpdateToShow());
    expect(result.current).toBeNull();
  });
});
