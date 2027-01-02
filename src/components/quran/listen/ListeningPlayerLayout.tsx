import { use, type ReactNode } from "react";
import { ScrollView } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AudioPlayer } from "@/components/audio/AudioPlayer";
import { NARROW, PanePair } from "@/components/ui/pane-pair";
import { ScreenContent, screenGutterWidth } from "@/components/ui/screen-content";
import { SkyOccluder } from "@/components/ui/sky-background";
import { SkyOccluderContext } from "@/components/ui/sky-background/occluder";
import { VStack } from "@/components/ui/vstack";

type Props = {
  children: ReactNode;
  /** Stands beside the list where two panes fit, under the player while one plays. */
  beside?: ReactNode;
};

/**
 * A Listening list with its player: the bar under the list on one pane, the
 * full player beside it where two fit.
 */
export const ListeningPlayerLayout = ({ children, beside }: Props) => {
  const insets = useSafeAreaInsets();
  const remeasure = use(SkyOccluderContext)?.remeasure;

  return (
    <AudioPlayer padBottomInset>
      {({ bar, panel }) => (
        <PanePair
          narrow={NARROW.START}
          start={
            <VStack flex={1}>
              {children}
              {bar}
            </VStack>
          }
          end={
            panel || beside ? (
              // Its own scroll: the screen's status-bar fade stays with the list.
              <ScrollView
                onLayout={remeasure}
                onContentSizeChange={remeasure}
                onScrollEndDrag={remeasure}
                onMomentumScrollEnd={remeasure}
                contentContainerStyle={{
                  paddingTop: insets.top,
                  paddingBottom: insets.bottom + screenGutterWidth(),
                }}>
                <SkyOccluder column>
                  <ScreenContent paddingTop={panel ? "$1" : "$4"} gap="$section">
                    {panel}
                    {beside}
                  </ScreenContent>
                </SkyOccluder>
              </ScrollView>
            ) : null
          }
        />
      )}
    </AudioPlayer>
  );
};
