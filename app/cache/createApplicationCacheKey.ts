import type Context from "@core/Context/Context";

const canonicalize = (value: unknown): unknown => {
	if (Array.isArray(value)) return value.map(canonicalize);
	if (!value || typeof value !== "object") return value;

	return Object.fromEntries(
		Object.entries(value)
			.filter(([, entry]) => entry !== undefined)
			.sort(([left], [right]) => left.localeCompare(right))
			.map(([key, entry]) => [key, canonicalize(entry)]),
	);
};

export const createApplicationCacheKey = (ctx: Context, request: unknown): string =>
	JSON.stringify(
		canonicalize({
			context: {
				contentLanguage: ctx.contentLanguage,
				viewId: ctx.viewId,
			},
			request,
		}),
	);
