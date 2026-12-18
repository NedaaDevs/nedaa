import { screen, userEvent } from "@testing-library/react-native";

import QuranDbGate from "@/components/quran/QuranDbGate";
import { QuranDbReadyState, QuranTheme } from "@/enums/quran";
import { renderWithTheme } from "@/test-helpers/theme";

const downloadTitle = "Downloading the Quran text";
const downloadDetail = "This happens once on this device. The pages download next.";
const preparing = "Preparing the Quran…";

it("explains the two downloads during the first content DB install", async () => {
  await renderWithTheme(
    <QuranDbGate
      requiresDownload
      state={QuranDbReadyState.LOADING}
      showLoading
      quranTheme={QuranTheme.SEPIA}
      onRetry={jest.fn()}
    />
  );

  expect(screen.getByText(downloadTitle)).toBeOnTheScreen();
  expect(screen.getByText(downloadDetail)).toBeOnTheScreen();
  expect(screen.queryByText(preparing)).toBeNull();
});

it("keeps the preparing message when the content DB is installed", async () => {
  await renderWithTheme(
    <QuranDbGate
      requiresDownload={false}
      state={QuranDbReadyState.LOADING}
      showLoading
      quranTheme={QuranTheme.SEPIA}
      onRetry={jest.fn()}
    />
  );

  expect(screen.getByText(preparing)).toBeOnTheScreen();
  expect(screen.queryByText(downloadTitle)).toBeNull();
  expect(screen.queryByText(downloadDetail)).toBeNull();
});

it("keeps the open error and retry action after a first-install failure", async () => {
  const onRetry = jest.fn();

  await renderWithTheme(
    <QuranDbGate
      requiresDownload
      state={QuranDbReadyState.ERROR}
      showLoading
      quranTheme={QuranTheme.SEPIA}
      onRetry={onRetry}
    />
  );

  expect(screen.getByText("Couldn't open the Quran. Please try again.")).toBeOnTheScreen();
  expect(screen.queryByText(downloadTitle)).toBeNull();
  expect(screen.queryByText(downloadDetail)).toBeNull();
  await userEvent.press(screen.getByRole("button", { name: "Try again" }));
  expect(onRetry).toHaveBeenCalledTimes(1);
});
