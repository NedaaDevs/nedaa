import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";

import type { TapBars } from "@/components/quran/engine/chrome/useTapBars";
import { screenReaderActivate } from "@/components/ui/hold-to-confirm/useHold";
import { sizeValue } from "@/components/ui/media";

type CalledBarsProps = Pick<TapBars, "shown" | "call" | "hide">;

/**
 * The bars' unseen button, for people who call controls by name. Touches pass
 * through it; unlike `none`, `box-none` leaves the view interactive on iOS.
 */
const CalledBars = ({ shown, call, hide }: CalledBarsProps) => {
  const { t } = useTranslation();
  const touch = sizeValue("$target");
  return (
    <View
      accessible
      accessibilityRole="button"
      accessibilityLabel={t(shown ? "a11y.quran.hideControls" : "a11y.quran.showControls")}
      {...screenReaderActivate(shown ? hide : call)}
      pointerEvents="box-none"
      style={[styles.target, { width: touch, height: touch, marginTop: -touch / 2 }]}
    />
  );
};

const styles = StyleSheet.create({
  // Halfway down the page's edge, clear of the bars above and below.
  target: {
    position: "absolute",
    top: "50%",
    end: 0,
  },
});

export default CalledBars;
