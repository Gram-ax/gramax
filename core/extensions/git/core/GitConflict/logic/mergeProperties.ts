export type PropertyDispute = {
	key: string;
	mine: unknown;
	incoming: unknown;
	/** Kept after the answer, so the reader can see what was taken and take the other one. */
	decided?: "mine" | "incoming";
};

export const openDisputes = (disputes: PropertyDispute[]) => disputes.filter((dispute) => !dispute.decided);

export type MergedProperties = {
	props: Record<string, unknown>;
	disputes: PropertyDispute[];
	unioned: string[];
};

/** Keys whose value is a set to their author: two people adding different entries do not disagree. */
const UNIONED_KEYS = new Set(["tags", "searchPhrases"]);

/** Place in the navigation: both moving it is not worth a question, and the reader can drag it again. */
const MINE_KEPT_KEYS = new Set(["order"]);

/** Catalog properties live in one list, but each of them is its own question. */
export const CATALOG_PROPERTIES_KEY = "properties";
const CATALOG_PROPERTY_PREFIX = `${CATALOG_PROPERTIES_KEY}.`;

export const catalogPropertyKey = (id: string) => `${CATALOG_PROPERTY_PREFIX}${id}`;

export const catalogPropertyId = (key: string): string | null =>
	key.startsWith(CATALOG_PROPERTY_PREFIX) ? key.slice(CATALOG_PROPERTY_PREFIX.length) : null;

type CatalogPropertyValue = { id: string; value?: unknown };

const isCatalogPropertyList = (value: unknown): value is CatalogPropertyValue[] =>
	value === undefined ||
	(Array.isArray(value) && value.every((entry) => entry && typeof entry === "object" && "id" in entry));

const byId = (list: CatalogPropertyValue[] | undefined) =>
	new Map((list ?? []).map((entry) => [String(entry.id), entry]));

/** Whether the catalog defines the property: the app drops the value of one it does not on read. */
export type KnowsProperty = (id: string) => boolean;

export const catalogKnowsProperty =
	(definitions: { id: string }[] | undefined): KnowsProperty =>
	(id) =>
		(definitions ?? []).some((definition) => definition.id === id);

const mergeCatalogProperties = (
	base: CatalogPropertyValue[] | undefined,
	mine: CatalogPropertyValue[] | undefined,
	incoming: CatalogPropertyValue[] | undefined,
	knowsProperty: KnowsProperty,
) => {
	const [baseById, mineById, incomingById] = [byId(base), byId(mine), byId(incoming)];
	const merged = new Map(mineById);
	const disputes: PropertyDispute[] = [];

	for (const id of new Set([...baseById.keys(), ...mineById.keys(), ...incomingById.keys()])) {
		const [was, mineEntry, incomingEntry] = [baseById.get(id), mineById.get(id), incomingById.get(id)];
		if (same(was, incomingEntry) || same(mineEntry, incomingEntry)) continue;
		if (same(was, mineEntry)) {
			if (incomingEntry) merged.set(id, incomingEntry);
			else merged.delete(id);
			continue;
		}
		if (!knowsProperty(id)) continue;
		disputes.push({ incoming: incomingEntry?.value, key: catalogPropertyKey(id), mine: mineEntry?.value });
	}

	return { disputes, list: [...merged.values()] };
};

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

const union = (mine: unknown[], incoming: unknown[]): unknown[] => {
	const seen = new Set<string>();
	return [...mine, ...incoming].filter((entry) => {
		const key = JSON.stringify(entry);
		if (seen.has(key)) return false;
		seen.add(key);
		return true;
	});
};

/**
 * The three property blocks reconciled key by key.
 *
 * `props` carries the reader's value wherever the two sides disagree, so the caller can write the
 * file without deciding anything; the decision is the dispute it hands back.
 */
const mergeProperties = (
	base: Record<string, unknown>,
	mine: Record<string, unknown>,
	incoming: Record<string, unknown>,
	knowsProperty: KnowsProperty,
): MergedProperties => {
	const props: Record<string, unknown> = { ...mine };
	const disputes: PropertyDispute[] = [];
	const unioned: string[] = [];

	for (const key of new Set([...Object.keys(base), ...Object.keys(mine), ...Object.keys(incoming)])) {
		if (same(base[key], incoming[key])) continue;
		if (same(base[key], mine[key])) {
			if (key in incoming) props[key] = incoming[key];
			else delete props[key];
			continue;
		}
		if (same(mine[key], incoming[key]) || MINE_KEPT_KEYS.has(key)) continue;
		if (
			key === CATALOG_PROPERTIES_KEY &&
			isCatalogPropertyList(base[key]) &&
			isCatalogPropertyList(mine[key]) &&
			isCatalogPropertyList(incoming[key])
		) {
			const catalog = mergeCatalogProperties(base[key], mine[key], incoming[key], knowsProperty);
			if (catalog.list.length) props[key] = catalog.list;
			else delete props[key];
			disputes.push(...catalog.disputes);
			continue;
		}
		if (UNIONED_KEYS.has(key) && Array.isArray(mine[key]) && Array.isArray(incoming[key])) {
			props[key] = union(mine[key], incoming[key]);
			unioned.push(key);
			continue;
		}
		disputes.push({ incoming: incoming[key], key, mine: mine[key] });
	}

	return { disputes, props, unioned };
};

export default mergeProperties;
