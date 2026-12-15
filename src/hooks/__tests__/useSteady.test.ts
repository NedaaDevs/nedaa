import { renderHook } from "@testing-library/react-native";

import { useSteady } from "@/hooks/useSteady";

describe("useSteady", () => {
  it("keeps its identity across renders and runs the latest function", async () => {
    const hook = await renderHook(({ by }: { by: number }) => useSteady((n: number) => n * by), {
      initialProps: { by: 2 },
    });
    const first = hook.result.current;
    expect(first(3)).toBe(6);

    await hook.rerender({ by: 10 });
    expect(hook.result.current).toBe(first);
    expect(first(3)).toBe(30);
  });
});
