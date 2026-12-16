/** The four-step onboarding switch, as a test turns it; off as it ships. */
export const fourStepSwitch = { on: false };

/**
 * The onboarding constants with that switch live in them. A getter set on the
 * object, since a spread would read the switch once as the module loads.
 */
export const onboardingConstants: object = Object.defineProperty(
  { ...jest.requireActual<object>("@/constants/Onboarding") },
  "FOUR_STEP_ONBOARDING",
  { get: () => fourStepSwitch.on }
);
