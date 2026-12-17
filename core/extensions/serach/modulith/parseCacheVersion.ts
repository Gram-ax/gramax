/**
 * The parse cache recipe of production builds: a cached parse outlives a release that keeps it. Bump it with every
 * change to what a parse puts into the cache, the search text and the links; `parseCacheVersion.unit.test.ts` fails
 * until it is bumped.
 */
export const PARSE_CACHE_VERSION = "search-parse:1";
