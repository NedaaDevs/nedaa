import type { Href } from "expo-router";

import { BACK_DESTINATION } from "@/constants/BackDestinations";
import {
  ATHKAR_FOCUS_HREF,
  COLLECTION_PARAM,
  SESSION_SOURCE,
  type CollectionSource,
  type SessionSource,
} from "@/constants/AthkarSession";

export const DAILY_SOURCE: SessionSource = { kind: SESSION_SOURCE.DAILY };

const collectionId = (source: CollectionSource): number =>
  source.kind === SESSION_SOURCE.HISN ? source.categoryId : source.groupId;

// The screens that open on a collection.
type CollectionPathname = typeof BACK_DESTINATION.ATHKAR_COLLECTION.href | typeof ATHKAR_FOCUS_HREF;

const withCollection = (pathname: CollectionPathname, source: CollectionSource): Href => ({
  pathname,
  params: { [COLLECTION_PARAM.SOURCE]: source.kind, [COLLECTION_PARAM.ID]: collectionId(source) },
});

/** Where a collection opens on its own screen. */
export const collectionHref = (source: CollectionSource): Href =>
  withCollection(BACK_DESTINATION.ATHKAR_COLLECTION.href, source);

/** Where Focus opens on a source. */
export const focusHref = (source: SessionSource): Href =>
  source.kind === SESSION_SOURCE.DAILY
    ? ATHKAR_FOCUS_HREF
    : withCollection(ATHKAR_FOCUS_HREF, source);

type RouteParams = Readonly<Record<string, string | string[] | undefined>>;

const WHOLE_NUMBER = /^\d+$/;

/** The collection a route's params name; null when they name none. */
export const parseCollectionSource = (params: RouteParams): CollectionSource | null => {
  const raw = params[COLLECTION_PARAM.ID];
  if (typeof raw !== "string" || !WHOLE_NUMBER.test(raw)) return null;
  const id = Number(raw);
  switch (params[COLLECTION_PARAM.SOURCE]) {
    case SESSION_SOURCE.HISN:
      return { kind: SESSION_SOURCE.HISN, categoryId: id };
    case SESSION_SOURCE.CUSTOM:
      return { kind: SESSION_SOURCE.CUSTOM, groupId: id };
    default:
      return null;
  }
};

/** The source Focus was opened on; params that name no collection are the daily session. */
export const parseSessionSource = (params: RouteParams): SessionSource =>
  parseCollectionSource(params) ?? DAILY_SOURCE;
