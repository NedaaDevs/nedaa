// First: expo-router's testing library re-mocks Reanimated as it loads.
import AthanPlaybackRedirect from "@/app/settings/athanPlayback";
import CustomSoundsRedirect from "@/app/settings/customSounds";
import NotificationRedirect from "@/app/settings/notification";
import OtherRemindersRedirect from "@/app/settings/otherReminders";
import type { ComponentType } from "react";
import { Text } from "react-native";
import { usePathname } from "expo-router";
import { renderRouter, screen } from "expo-router/testing-library";

import { BACK_DESTINATION } from "@/constants/BackDestinations";
import { normalizeRoutePath } from "@/test-helpers/routeTree";

const Pathname = () => <Text testID="pathname">{usePathname()}</Text>;

// Old links keep landing: each alert screen sends to where its settings live.
describe("alert screen redirects", () => {
  it.each<[string, ComponentType, string]>([
    ["settings/notification", NotificationRedirect, BACK_DESTINATION.SETTINGS.href],
    ["settings/customSounds", CustomSoundsRedirect, BACK_DESTINATION.SETTINGS.href],
    ["settings/otherReminders", OtherRemindersRedirect, BACK_DESTINATION.HOME.href],
    ["settings/athanPlayback", AthanPlaybackRedirect, BACK_DESTINATION.HOME.href],
  ])("sends /%s on", async (route, Screen, target) => {
    await renderRouter(
      {
        [route]: Screen,
        [BACK_DESTINATION.SETTINGS.route]: Pathname,
        [BACK_DESTINATION.HOME.route]: Pathname,
      },
      { initialUrl: `/${route}` }
    );

    expect(screen.getByTestId("pathname")).toHaveTextContent(normalizeRoutePath(target));
  });
});
