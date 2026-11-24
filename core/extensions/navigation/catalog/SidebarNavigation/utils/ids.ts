// Shared instances: a fresh `[]`/`new Set()` in a zustand selector fails its Object.is check and re-renders every row.
export const EMPTY_IDS: string[] = [];
export const EMPTY_ID_SET: ReadonlySet<string> = new Set();

export const withId = (ids: ReadonlySet<string>, id: string, present: boolean): ReadonlySet<string> => {
	if (ids.has(id) === present) return ids;
	const next = new Set(ids);
	if (present) next.add(id);
	else next.delete(id);
	return next;
};

export const withoutIds = (ids: ReadonlySet<string>, removed: string[]): ReadonlySet<string> => {
	if (!removed.some((id) => ids.has(id))) return ids;
	const next = new Set(ids);
	for (const id of removed) next.delete(id);
	return next;
};
