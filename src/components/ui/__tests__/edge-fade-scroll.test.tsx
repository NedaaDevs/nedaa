import { Platform, StyleSheet, Text, type ViewStyle } from "react-native";
import { fireEvent, render, screen } from "@testing-library/react-native";

import {
  EDGE_FADE_LENGTH,
  EDGE_FADE_PART,
  EdgeFadeScrollView,
  edgeFadeFor,
} from "@/components/ui/edge-fade-scroll";
import { PlatformType } from "@/enums/app";

const SCROLL = "scroll";
const PAD = 6;

const contentOf = () => StyleSheet.flatten(screen.getByTestId(SCROLL).props.contentContainerStyle);

const renderScroll = async (
  contentContainerStyle: ViewStyle = { paddingVertical: PAD },
  style?: ViewStyle
) => {
  await render(
    <EdgeFadeScrollView testID={SCROLL} style={style} contentContainerStyle={contentContainerStyle}>
      <Text>text</Text>
    </EdgeFadeScrollView>
  );
  return contentOf();
};

const measure = (height: number) =>
  fireEvent(screen.getByTestId(SCROLL), "layout", {
    nativeEvent: { layout: { x: 0, y: 0, width: 300, height } },
  });

describe("EdgeFadeScrollView", () => {
  const os = Platform.OS;
  afterEach(() => {
    Platform.OS = os;
  });

  it("masks both edges on iOS and pads the text clear of the fade", async () => {
    Platform.OS = PlatformType.IOS;
    const content = await renderScroll();
    expect(screen.getByTestId(EDGE_FADE_PART.MASK)).toContainElement(screen.getByTestId(SCROLL));
    expect(content.paddingTop).toBe(PAD + EDGE_FADE_LENGTH);
    expect(content.paddingBottom).toBe(PAD + EDGE_FADE_LENGTH);
  });

  it("uses the native fading edge on Android, with the same padding", async () => {
    Platform.OS = PlatformType.ANDROID;
    const content = await renderScroll();
    expect(screen.queryByTestId(EDGE_FADE_PART.MASK)).toBeNull();
    expect(screen.getByTestId(SCROLL)).toHaveProp("fadingEdgeLength", {
      start: EDGE_FADE_LENGTH,
      end: EDGE_FADE_LENGTH,
    });
    expect(content.paddingBottom).toBe(PAD + EDGE_FADE_LENGTH);
  });

  it("shortens the fade on a short scroll, so most of its height stays clear", async () => {
    Platform.OS = PlatformType.IOS;
    await renderScroll();
    const short = 34;
    await measure(short);
    const content = contentOf();
    expect(edgeFadeFor(short)).toBeLessThanOrEqual(short / 4);
    expect(content.paddingBottom).toBe(PAD + edgeFadeFor(short));
    expect(edgeFadeFor(400)).toBe(EDGE_FADE_LENGTH);
  });

  it("shortens the native edge and both paddings together on a short Android scroll", async () => {
    Platform.OS = PlatformType.ANDROID;
    await renderScroll();
    const short = 34;
    const fade = edgeFadeFor(short);
    expect(fade).toBeLessThan(EDGE_FADE_LENGTH);
    await measure(short);
    expect(screen.getByTestId(SCROLL)).toHaveProp("fadingEdgeLength", { start: fade, end: fade });
    const content = contentOf();
    expect(content.paddingTop).toBe(PAD + fade);
    expect(content.paddingBottom).toBe(PAD + fade);
  });

  it("adds the fade to a side's own padding before the vertical one", async () => {
    Platform.OS = PlatformType.IOS;
    const top = 2;
    const sided = await renderScroll({ paddingTop: top, paddingVertical: PAD });
    expect(sided.paddingTop).toBe(top + EDGE_FADE_LENGTH);
    expect(sided.paddingBottom).toBe(PAD + EDGE_FADE_LENGTH);
  });

  it("adds the fade to plain padding at both ends", async () => {
    Platform.OS = PlatformType.IOS;
    const all = 10;
    const even = await renderScroll({ padding: all });
    expect(even.paddingTop).toBe(all + EDGE_FADE_LENGTH);
    expect(even.paddingBottom).toBe(all + EDGE_FADE_LENGTH);
  });

  it("gives the caller's style to the iOS mask, and the scroll fills it", async () => {
    Platform.OS = PlatformType.IOS;
    const style = { height: 200, marginTop: 4 };
    await renderScroll(undefined, style);
    expect(screen.getByTestId(EDGE_FADE_PART.MASK)).toHaveStyle(style);
    expect(screen.getByTestId(SCROLL)).toHaveStyle({ flexGrow: 1, flexShrink: 1 });
    expect(screen.getByTestId(SCROLL)).not.toHaveStyle({ height: 200 });
  });
});
