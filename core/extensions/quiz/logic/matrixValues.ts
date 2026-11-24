export const MATRIX_NOT_APPLICABLE = "n/a";

export const toColumnList = (value: unknown): string[] =>
	Array.isArray(value)
		? value.filter((item): item is string => typeof item === "string")
		: typeof value === "string"
			? [value]
			: [];
