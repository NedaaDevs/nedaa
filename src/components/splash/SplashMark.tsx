import { BrandMark } from "@/components/ui/brand-mark";
import { SPLASH_LOGO_SIZE, SPLASH_MARK_SCALE, SPLASH_PART } from "@/constants/Splash";

/** The splash image's logo as a vector, so it draws in the cover's first frame. */
export const SplashMark = ({ color }: { color: string }) => (
  <BrandMark
    size={SPLASH_LOGO_SIZE}
    color={color}
    inset={SPLASH_MARK_SCALE}
    testID={SPLASH_PART.MARK}
  />
);
