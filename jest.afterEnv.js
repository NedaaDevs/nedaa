/* global afterAll */
// A real interval left running by a suite fires after jest tears that suite
// down; each suite stops its own when it ends.
const { trackIntervals } = require("./src/test-helpers/suiteIntervals");

afterAll(trackIntervals(globalThis));
