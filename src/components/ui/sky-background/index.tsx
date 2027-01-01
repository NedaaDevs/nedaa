import { use, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useWindowDimensions, type LayoutChangeEvent, type ViewInstance } from "react-native";
import { SafeAreaInsetsContext } from "react-native-safe-area-context";

import { SideRoom } from "@/components/ui/side-room";
import { OpaqueBackground } from "@/components/ui/background";
import { SkyBodiesContext, useSkyBodyClaims } from "@/components/ui/sky-background/bodies";
import {
  SkyOccluder,
  SkyOccluderContext,
  SkyScrollView,
  SkyStaticView,
} from "@/components/ui/sky-background/occluder";
import { SKY_PART } from "@/components/ui/sky-background/parts";
import { SkyPaint } from "@/components/ui/sky-background/SkyPaint";
import { useBodyOpacity } from "@/components/ui/sky-background/useBodyOpacity";
import { LiveSkyContext, useLiveSky } from "@/components/ui/sky-background/useLiveSky";
import { useScreenLive } from "@/hooks/useScreenLive";
import { useStatusBarFade } from "@/hooks/useStatusBarFade";
import { measureNow } from "@/utils/measureNow";
import { belowLine, sideColumns, type WindowRect } from "@/utils/sky";

export { SKY_PART, SkyOccluder, SkyScrollView, SkyStaticView };

type Props = {
  children?: ReactNode;
  /** Holds the sky still while its screen is out of focus. */
  paused?: boolean;
  /** A small picture of a sky, not a screen's: no status bar covers its sun or moon. */
  decorative?: boolean;
};

/** The screen surface: the sky for the current brightness, phase and hour. */
export const SkyBackground = ({ children, paused = false, decorative = false }: Props) => {
  const window = useWindowDimensions();
  const [size, setSize] = useState({ width: window.width, height: window.height });
  const insets = use(SafeAreaInsetsContext);
  const insetTop = insets?.top ?? 0;
  const sky = useLiveSky();
  const { scene, celestial, hijriDay, isRTL, reduced } = sky;

  // Text blocks over the sky, in window points, and where the sky itself sits.
  const [boxes, setBoxes] = useState<Record<string, WindowRect>>({});
  const [origin, setOrigin] = useState({ x: 0, y: 0 });
  // The status bar's bottom edge in the canvas's own points: a sky that starts
  // below the window's top has none over it. No provider, no bar. Until the sky
  // is measured, it is taken to start at the window's top, as a screen's does.
  const clearTop = decorative ? 0 : Math.max(0, insetTop - origin.y);
  const sides =
    decorative || !insets
      ? undefined
      : sideColumns(insets, window.width, { x: origin.x, width: size.width });
  const [epoch, setEpoch] = useState(0);
  const canvas = useRef<ViewInstance>(null);
  // Stable, and a no-op for an unchanged box: measuring never loops a render.
  const [report] = useState(
    () => (id: string, box: WindowRect | null) =>
      setBoxes((current) => {
        const old = current[id];
        if (!box) {
          return old
            ? Object.fromEntries(Object.entries(current).filter(([key]) => key !== id))
            : current;
        }
        const same =
          old && (Object.keys(box) as (keyof WindowRect)[]).every((k) => old[k] === box[k]);
        return same ? current : { ...current, [id]: box };
      })
  );
  const [place] = useState(
    () => (box: WindowRect) =>
      setOrigin((was) => (was.x === box.x && was.y === box.y ? was : { x: box.x, y: box.y }))
  );
  // Before paint, so the first frame knows where the sky sits; again as the
  // screen settles, which can move it.
  useLayoutEffect(() => {
    measureNow(canvas.current, place);
  }, [epoch, place]);
  const registry = { report, epoch, remeasure: () => setEpoch((value) => value + 1) };

  // Text the status bar hides leaves the sun and moon bright.
  const fade = useStatusBarFade();
  const all = Object.values(boxes);
  const shown = fade ? belowLine(all, fade.hidden) : all;
  const onSky = shown.map(({ x, y, width, height }) => ({
    x: x - origin.x,
    y: y - origin.y,
    width,
    height,
  }));
  // A view that draws the sun and moon itself claims them from the sky.
  const { claim, claimed, claimedAtOnce } = useSkyBodyClaims();
  const { bodyOpacity, drawn, restFade } = useBodyOpacity({
    ...sky,
    ...size,
    clearTop,
    sides,
    boxes: onSky,
    claimed,
    claimedAtOnce,
  });

  const onLayout = ({ nativeEvent }: LayoutChangeEvent) => {
    setSize({ width: nativeEvent.layout.width, height: nativeEvent.layout.height });
    measureNow(canvas.current, place);
  };

  return (
    <OpaqueBackground onLayout={onLayout}>
      <SkyPaint
        ref={canvas}
        scene={scene}
        // Without the bodies, the glow rests in its corner.
        celestial={drawn ? celestial : undefined}
        hijriDay={hijriDay}
        isRTL={isRTL}
        reduced={reduced || paused}
        {...size}
        clearTop={clearTop}
        sides={sides}
        bodies={drawn}
        bodyOpacity={bodyOpacity}
        restFade={restFade}
      />
      <LiveSkyContext value={sky}>
        <SkyBodiesContext value={claim}>
          <SkyOccluderContext value={registry}>{children}</SkyOccluderContext>
        </SkyBodiesContext>
      </LiveSkyContext>
    </OpaqueBackground>
  );
};

const OwnSky = ({ children }: Pick<Props, "children">) => {
  const live = useScreenLive();
  return (
    <SkyBackground paused={!live}>
      {/* The sky runs under side tabs and insets; the content stands clear of them. */}
      <SideRoom>{children}</SideRoom>
    </SkyBackground>
  );
};

/** A route's sky: held still while out of focus or hidden by an overlay. */
export const ScreenSky = ({ children }: Pick<Props, "children">) =>
  // Panes drawn under one sky share it, so the two halves are one scene.
  use(SkyOccluderContext) ? children : <OwnSky>{children}</OwnSky>;
