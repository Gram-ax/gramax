// GES has its own copy in services/core/Logic/Quiz/showIf.ts — keep both in sync.
export const parseShowIf = (value: unknown): string[] | undefined => {
	const items = typeof value === "string" ? value.split(",") : Array.isArray(value) ? value : [];
	const ids = items
		.filter((item): item is string => typeof item === "string")
		.map((item) => item.trim())
		.filter(Boolean);
	return ids.length ? ids : undefined;
};

export const formatShowIf = (showIf: readonly string[] | null | undefined): string | undefined =>
	showIf?.length ? showIf.join(",") : undefined;
