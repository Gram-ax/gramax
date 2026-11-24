// The ui-kit multi-select finds the clicked option by its label, compared case-insensitively.
export const uniqueOptionLabels = (titles: string[]): string[] => {
	const seen = new Map<string, number>();
	return titles.map((title) => {
		const key = title.trim().toLowerCase();
		const count = (seen.get(key) ?? 0) + 1;
		seen.set(key, count);
		return count === 1 ? title : `${title.trim()} (${count})`;
	});
};
