import { ScrollView, Text } from "react-native";
import { render } from "@testing-library/react-native";

import { ReaderPage } from "@/components/athkar/session/ReaderPage";

describe("ReaderPage", () => {
  let scrollTo: jest.SpyInstance;
  beforeEach(() => {
    // The mock's scrollTo is shared across tests: start its calls empty.
    scrollTo = jest.spyOn(ScrollView.prototype, "scrollTo").mockImplementation(() => {});
    scrollTo.mockClear();
  });
  afterEach(() => scrollTo.mockRestore());

  const page = (shows: string) => (
    <ReaderPage shows={shows}>
      <Text>{shows}</Text>
    </ReaderPage>
  );

  it("opens the next dhikr at the top of the page", async () => {
    const { rerender } = await render(page("first"));
    expect(scrollTo).not.toHaveBeenCalled();

    await rerender(page("second"));
    expect(scrollTo).toHaveBeenCalledTimes(1);
    expect(scrollTo).toHaveBeenCalledWith({ y: 0, animated: false });
  });

  it("keeps the offset while the same dhikr stays", async () => {
    const { rerender } = await render(page("first"));
    await rerender(page("first"));
    expect(scrollTo).not.toHaveBeenCalled();
  });
});
