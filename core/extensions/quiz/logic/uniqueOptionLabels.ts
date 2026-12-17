const labelKey = (title: string) => title.trim().toLowerCase();

// The ui-kit multi-select finds the clicked option by its label, compared case-insensitively.
export const uniqueOptionLabels = (titles: string[]): string[] => {
	const seen = new Map<string, number>();
	return titles.map((title) => {
		const key = labelKey(title);
		const count = (seen.get(key) ?? 0) + 1;
		seen.set(key, count);
		return count === 1 ? title : `${title.trim()} (${count})`;
	});
};

export const findRepeatedLabels = (titles: string[]): boolean[] => {
	const counts = new Map<string, number>();
	for (const title of titles) counts.set(labelKey(title), (counts.get(labelKey(title)) ?? 0) + 1);
	return titles.map((title) => !!labelKey(title) && (counts.get(labelKey(title)) ?? 0) > 1);
};
