import { useState } from "react";
import {
  Platform,
  ScrollView,
  StyleSheet,
  View,
  type ScrollViewProps,
  type ViewStyle,
} from "react-native";
import MaskedView from "@react-native-masked-view/masked-view";

import { PlatformType } from "@/enums/app";

/** Test ids for the fade's views; the screen reader sees none of them. */
export const EDGE_FADE_PART = {
  /** Masks the text at both ends of the scroll, on iOS. */
  MASK: "edge-fade-mask",
} as const;

/** How far the text fades at each end, in points. */
export const EDGE_FADE_LENGTH = 16;

// Only a mask's alpha counts: content shows where the mask is opaque.
const SHOWN = "#000000";
const CLEAR = "#00000000";
const FADE_IN = `linear-gradient(180deg, ${CLEAR}, ${SHOWN})`;
const FADE_OUT = `linear-gradient(180deg, ${SHOWN}, ${CLEAR})`;

/** The fade for a scroll this tall; a short one keeps most of it clear. */
export const edgeFadeFor = (height: number) =>
  height > 0 ? Math.min(EDGE_FADE_LENGTH, Math.floor(height / 4)) : EDGE_FADE_LENGTH;

/** The padding at one end, with the fade's room added to it. */
const endPadding = (style: ViewStyle, end: "paddingTop" | "paddingBottom", fade: number) => {
  const own = style[end] ?? style.paddingVertical ?? style.padding ?? 0;
  return (typeof own === "number" ? own : 0) + fade;
};

/** A scroll whose text fades at both edges: a cut line reads as more. */
// Padding the fade's length at each end keeps text at rest clear of the fade.
export const EdgeFadeScrollView = ({
  style,
  contentContainerStyle,
  onLayout,
  ...props
}: Omit<ScrollViewProps, "fadingEdgeLength">) => {
  const [fade, setFade] = useState(EDGE_FADE_LENGTH);
  const measured: ScrollViewProps["onLayout"] = (event) => {
    setFade(edgeFadeFor(event.nativeEvent.layout.height));
    onLayout?.(event);
  };
  const content = StyleSheet.flatten(contentContainerStyle) ?? {};
  const padded = [
    contentContainerStyle,
    {
      paddingTop: endPadding(content, "paddingTop", fade),
      paddingBottom: endPadding(content, "paddingBottom", fade),
    },
  ];
  // On Android a mask keeps a window-sized bitmap; the native edge fades alike.
  if (Platform.OS === PlatformType.ANDROID) {
    return (
      <ScrollView
        {...props}
        style={style}
        contentContainerStyle={padded}
        onLayout={measured}
        fadingEdgeLength={{ start: fade, end: fade }}
      />
    );
  }
  return (
    <MaskedView
      testID={EDGE_FADE_PART.MASK}
      style={style}
      maskElement={
        <View style={styles.fill}>
          <View style={{ height: fade, experimental_backgroundImage: FADE_IN }} />
          <View style={[styles.fill, styles.shown]} />
          <View style={{ height: fade, experimental_backgroundImage: FADE_OUT }} />
        </View>
      }>
      <ScrollView
        {...props}
        style={styles.scroll}
        contentContainerStyle={padded}
        onLayout={measured}
      />
    </MaskedView>
  );
};

const styles = StyleSheet.create({
  fill: { flex: 1 },
  shown: { backgroundColor: SHOWN },
  // Fills the mask's box, which takes the layout the caller gave the scroll.
  scroll: { flexGrow: 1, flexShrink: 1 },
});
