import { asError } from "@/utils/asError";

describe("asError", () => {
  it("keeps an Error and wraps anything else", () => {
    const error = new Error("closed");
    expect(asError(error)).toBe(error);
    expect(asError("closed")).toEqual(new Error("closed"));
    expect(asError({ message: "db locked" })).toEqual(new Error("db locked"));
    expect(asError(null)).toEqual(new Error("null"));
  });
});
