import { Box } from "@/components/ui/box";
import { BrandMark } from "@/components/ui/brand-mark";
import { useBrightness } from "@/components/ui/theme-color";
import { ONBOARDING_MARK, ONBOARDING_PART } from "@/constants/Onboarding";
import { SPLASH_MARK } from "@/constants/Splash";

/** The app's mark straight on the sky, in the splash's colour. */
export const OnboardingMark = () => (
  <Box testID={ONBOARDING_PART.MARK}>
    <BrandMark
      size={ONBOARDING_MARK.size}
      color={SPLASH_MARK[useBrightness()]}
      inset={ONBOARDING_MARK.inset}
    />
  </Box>
);
