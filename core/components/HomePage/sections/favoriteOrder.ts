/** Reorder the matching names in their existing slots, preserving any names absent from the draft. */
export const applyFavoriteOrder = (current: readonly string[], order: readonly string[]): string[] => {
	const currentNames = new Set(current);
	const ordered = Array.from(new Set(order)).filter((name) => currentNames.has(name));
	const orderedNames = new Set(ordered);
	let index = 0;
	return Array.from(currentNames, (name) => (orderedNames.has(name) ? ordered[index++] : name));
};
