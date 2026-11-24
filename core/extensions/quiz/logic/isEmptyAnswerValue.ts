// GES has its own copy in services/core/Logic/Quiz/isEmptyAnswerValue.ts — keep both in sync.
export const isEmptyAnswerValue = (value: unknown): boolean =>
	value === false || value === "" || value == null || (Array.isArray(value) && value.length === 0);
