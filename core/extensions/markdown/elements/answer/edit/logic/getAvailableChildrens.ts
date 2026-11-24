import type { AnswerType } from "../../types";

const PLACEHOLDER_TYPES = new Set<AnswerType>(["date", "user", "number", "slider", "scale", "rating"]);

export const isPlaceholderAnswer = (type: AnswerType): boolean => PLACEHOLDER_TYPES.has(type);

export const getAvailableChildrens = (type: AnswerType, isReadonly: boolean = false) => {
	if (isReadonly || PLACEHOLDER_TYPES.has(type)) return { right: false, left: false, content: true };
	return { right: true, left: true, content: true };
};
