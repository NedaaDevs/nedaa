import { Redirect } from "expo-router";

type BodyModule = typeof import("@/components/dev/DevLockHoldBody");

// Developer builds: holds an App Group database's write lock on demand.
// Release goes home and never requires the body.
const DevLockHold = () => {
  if (!__DEV__) return <Redirect href="/" />;
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { default: Body } = require("@/components/dev/DevLockHoldBody") as BodyModule;
  return <Body />;
};

export default DevLockHold;
