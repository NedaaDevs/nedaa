import { RINGING_GROUND_SHAPE } from "@/constants/AlarmRinging";
import { BRIGHTNESS, RINGING_GROUND, type Brightness } from "@/constants/Palette";

type Size = { width: number; height: number };

/** The glow over a ringing screen's base: the day's wash, the night's corner light. */
export const ringingGroundImage = (brightness: Brightness, { width, height }: Size): string => {
  const { glow, clear } = RINGING_GROUND[brightness];
  if (brightness === BRIGHTNESS.LIGHT) {
    return `linear-gradient(180deg, ${glow.hex} 0px, ${clear.hex} ${RINGING_GROUND_SHAPE.WASH_DEPTH}px)`;
  }
  const { RADIUS_X, RADIUS_Y, X, Y, CLEAR_AT } = RINGING_GROUND_SHAPE.GLOW;
  const ellipse = `${RADIUS_X * width}px ${RADIUS_Y * height}px`;
  const centre = `${X * width}px ${Y * height}px`;
  return `radial-gradient(${ellipse} at ${centre}, ${glow.hex} 0%, ${clear.hex} ${CLEAR_AT}%)`;
};
