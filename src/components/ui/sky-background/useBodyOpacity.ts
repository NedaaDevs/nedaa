import { useEffect, useState } from "react";
import { Animated, Easing } from "react-native";

import type { SkyPaintProps } from "@/components/ui/sky-background/SkyPaint";
import { DURATION_MS } from "@/constants/Motion";
import { BODY_BEHIND_TEXT, BODY_RADIUS, CELESTIAL_BODY } from "@/constants/Sky";
import { bodyCentre, discOverlaps, type WindowRect } from "@/utils/sky";

type Args = Pick<
  SkyPaintProps,
  "scene" | "celestial" | "hijriDay" | "isRTL" | "reduced" | "clearTop" | "sides"
> & {
  /** The sky's box, in the points it paints in. */
  width: number;
  height: number;
  /** Text over the sky, in the same points. */
  boxes: readonly WindowRect[];
  /** Another view on the page draws the sun and moon. */
  claimed: boolean;
  /** The claim came as the sky mounted, so nothing is left to fade. */
  claimedAtOnce: boolean;
};

// Dims the sun or moon behind text, and fades it out while a view claims it.
// `drawn` holds the body on screen until that fade ends. Over the same fade,
// `restFade` lays the sky with its bodies in their corners over the paint, so
// the painted disc moves there, and back, without a jump.
export const useBodyOpacity = ({
  scene,
  celestial,
  hijriDay,
  isRTL,
  reduced,
  width,
  height,
  clearTop,
  sides,
  boxes,
  claimed,
  claimedAtOnce,
}: Args) => {
  const body = scene.sun
    ? { kind: CELESTIAL_BODY.SUN, disc: scene.sun.disc }
    : scene.moon && hijriDay !== undefined
      ? { kind: CELESTIAL_BODY.MOON, disc: scene.moon.moon.disc }
      : null;
  const centre =
    body && bodyCentre(body.kind, body.disc, width, height, isRTL, celestial, clearTop, sides);
  const hidden =
    body !== null &&
    centre !== null &&
    discOverlaps(centre.cx, centre.cy, BODY_RADIUS[body.kind], boxes);
  const [bodyOpacity] = useState(() => new Animated.Value(1));
  const [restOpacity] = useState(() => new Animated.Value(0));
  const atOnce = reduced || claimedAtOnce;
  const [drawn, setDrawn] = useState(!claimed);
  // The claim the paint last moved for, and whether it is moving still.
  const [movedFor, setMovedFor] = useState(claimed);
  const [moving, setMoving] = useState(false);
  // Drawn again before a fade in; a claim taken at once leaves none to fade.
  if (!claimed && !drawn) setDrawn(true);
  if (claimed && atOnce && drawn) setDrawn(false);
  if (claimed !== movedFor) {
    setMovedFor(claimed);
    setMoving(!atOnce);
  }

  useEffect(() => {
    const target = claimed ? 0 : hidden ? BODY_BEHIND_TEXT.opacity : 1;
    const rest = claimed ? 1 : 0;
    if (atOnce) {
      bodyOpacity.setValue(target);
      restOpacity.setValue(rest);
      return;
    }
    const timing = (value: Animated.Value, toValue: number) =>
      Animated.timing(value, {
        toValue,
        duration: DURATION_MS.GENTLE,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      });
    const fade = Animated.parallel([timing(bodyOpacity, target), timing(restOpacity, rest)]);
    fade.start(({ finished }) => {
      if (!finished) return;
      // Held on the JS side too, so the paint at rest mounts at it again on release.
      restOpacity.setValue(rest);
      if (claimed) setDrawn(false);
      setMoving(false);
    });
    return () => fade.stop();
  }, [claimed, hidden, atOnce, bodyOpacity, restOpacity]);

  return { bodyOpacity, drawn, restFade: moving ? restOpacity : undefined };
};
