import { askCatalogsDb } from "@core/CatalogsDb/CatalogsDb";

/** Undefined means the SQLite backend is unavailable. Null is a cache miss in SQLite. */
export const readParseCache = async (cacheKey: string): Promise<string | null | undefined> => {
	const result = await askCatalogsDb({ kind: "read-cache", cacheKey });
	return result && typeof result === "object" && "cacheValue" in result ? result.cacheValue : undefined;
};

export const writeParseCache = async (cacheKey: string, cacheValue: string): Promise<boolean> =>
	(await askCatalogsDb({ kind: "save-cache", cacheKey, cacheValue })) === true;

export const deleteParseCache = async (cacheKey: string, subtree = false): Promise<boolean> =>
	(await askCatalogsDb({ kind: "delete-cache", cacheKey, subtree })) === true;
