import t from "@ext/localization/locale/translate";
import { isAnswerOptions } from "@ext/markdown/elements/question/logic/questionTypeTraits";
import type { QuestionType } from "@ext/markdown/elements/question/types";
import type { IconCode } from "@ui-kit/Icon";

export type MenuType = "options" | Exclude<QuestionType, "one" | "many">;

export const MENU_TYPES: { value: MenuType; icon: IconCode; label: () => string }[] = [
	{ value: "options", icon: "list-todo", label: () => t("editor.question.types.options") },
	{ value: "select", icon: "square-chevron-down", label: () => t("editor.question.types.select") },
	{ value: "text", icon: "text-cursor-input", label: () => t("editor.question.types.text") },
	{ value: "number", icon: "hash", label: () => t("editor.question.types.number") },
	{ value: "scale", icon: "ellipsis", label: () => t("editor.question.types.scale") },
	{ value: "rating", icon: "star", label: () => t("editor.question.types.rating") },
	{ value: "ranking", icon: "arrow-up-down", label: () => t("editor.question.types.ranking") },
	{ value: "matrix", icon: "grid-3x3", label: () => t("editor.question.types.matrix") },
	{ value: "slider", icon: "sliders-horizontal", label: () => t("editor.question.types.slider") },
	{ value: "date", icon: "calendar-days", label: () => t("editor.question.types.date") },
	{ value: "user", icon: "user-round", label: () => t("editor.question.types.user") },
];

export const toMenuType = (type: QuestionType): MenuType => (isAnswerOptions(type) ? "options" : type);

export const toQuestionType = (value: MenuType): QuestionType => (value === "options" ? "one" : value);

export const getMultipleLabel = (type: QuestionType): string =>
	t(type === "user" ? "editor.question.multiple.user" : "editor.question.multiple.answers");
