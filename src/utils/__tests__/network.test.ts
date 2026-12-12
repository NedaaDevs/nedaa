import { NETWORK_TYPE_RULES } from "@/test-helpers/networkTypes";
import { isOffline, spendsMobileData, wifiOnlyMayRun } from "@/utils/network";

describe.each(NETWORK_TYPE_RULES)("on $type", (rule) => {
  it(`${rule.spendsMobileData ? "spends" : "does not spend"} mobile data`, () => {
    expect(spendsMobileData(rule.type)).toBe(rule.spendsMobileData);
  });

  it(`${rule.wifiOnlyMayRun ? "runs" : "holds"} a Wi-Fi-only download`, () => {
    expect(wifiOnlyMayRun(rule.type)).toBe(rule.wifiOnlyMayRun);
  });
});

describe("isOffline", () => {
  it.each([
    [{ isConnected: false }, true],
    [{ isConnected: true, isInternetReachable: false }, true],
    [{ isConnected: true, isInternetReachable: true }, false],
    [{}, false],
  ])("reads %j as offline: %s", (state, offline) => {
    expect(isOffline(state)).toBe(offline);
  });
});
