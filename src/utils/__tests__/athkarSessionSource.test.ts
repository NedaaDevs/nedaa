import type { Href } from "expo-router";
import { BACK_DESTINATION } from "@/constants/BackDestinations";

import { ATHKAR_FOCUS_HREF, COLLECTION_PARAM, SESSION_SOURCE } from "@/constants/AthkarSession";
import type { CollectionSource, SessionSource } from "@/constants/AthkarSession";
import {
  collectionHref,
  focusHref,
  parseCollectionSource,
  parseSessionSource,
} from "@/utils/athkarSessionSource";

const DAILY: SessionSource = { kind: SESSION_SOURCE.DAILY };
const HISN: CollectionSource = { kind: SESSION_SOURCE.HISN, categoryId: 12 };
const CUSTOM: CollectionSource = { kind: SESSION_SOURCE.CUSTOM, groupId: 3 };

/** Params with no whole id of a known kind. */
const NO_COLLECTION: Record<string, string | string[]>[] = [
  {},
  { [COLLECTION_PARAM.SOURCE]: SESSION_SOURCE.HISN },
  { [COLLECTION_PARAM.SOURCE]: SESSION_SOURCE.HISN, [COLLECTION_PARAM.ID]: "abc" },
  { [COLLECTION_PARAM.SOURCE]: SESSION_SOURCE.HISN, [COLLECTION_PARAM.ID]: "1.5" },
  { [COLLECTION_PARAM.SOURCE]: SESSION_SOURCE.CUSTOM, [COLLECTION_PARAM.ID]: "-2" },
  { [COLLECTION_PARAM.SOURCE]: SESSION_SOURCE.CUSTOM, [COLLECTION_PARAM.ID]: ["3", "4"] },
  { [COLLECTION_PARAM.SOURCE]: "elsewhere", [COLLECTION_PARAM.ID]: "3" },
  { [COLLECTION_PARAM.ID]: "3" },
];

/** The params a route reads back from an href. */
const paramsOf = (href: Href): Record<string, string> => {
  if (typeof href === "string") return {};
  return Object.fromEntries(
    Object.entries(href.params ?? {}).map(([key, value]) => [key, String(value)])
  );
};

describe("the Focus route's source", () => {
  test("the daily session is the bare path", () => {
    expect(focusHref(DAILY)).toBe(ATHKAR_FOCUS_HREF);
  });

  test.each([DAILY, HISN, CUSTOM])("an href reads back as its source: %o", (source) => {
    expect(parseSessionSource(paramsOf(focusHref(source)))).toEqual(source);
  });

  test.each(NO_COLLECTION)(
    "params that name no collection open the daily session: %o",
    (params) => {
      expect(parseSessionSource(params)).toEqual(DAILY);
    }
  );
});

describe("the collection route's source", () => {
  test.each([HISN, CUSTOM])("an href opens its own route and reads back: %o", (source) => {
    const href = collectionHref(source);
    expect(typeof href === "string" ? href : href.pathname).toBe(
      BACK_DESTINATION.ATHKAR_COLLECTION.href
    );
    expect(parseCollectionSource(paramsOf(href))).toEqual(source);
  });

  test.each(NO_COLLECTION)("params that name no collection name none: %o", (params) => {
    expect(parseCollectionSource(params)).toBeNull();
  });
});
