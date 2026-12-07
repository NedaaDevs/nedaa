// The app's test environment in New York's time zone, which skips 2:00 to
// 3:00 in spring. Set here, outside the test's copy of process.env.
const ExpoEnvironment = require("jest-expo/src/preset/nativeEnvironment");

class NewYorkEnvironment extends ExpoEnvironment {
  async setup() {
    this.zone = process.env.TZ;
    process.env.TZ = "America/New_York";
    await super.setup();
  }

  async teardown() {
    if (this.zone === undefined) delete process.env.TZ;
    else process.env.TZ = this.zone;
    await super.teardown();
  }
}

module.exports = NewYorkEnvironment;
