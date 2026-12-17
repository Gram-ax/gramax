import { pickReaderSettings } from "@ext/markdown/elements/question/logic/questionAttrs";
import type { StoredAnswer, StoredQuestion } from "@ext/markdown/elements/question/render/logic/QuestionsStore";
import type { QuestionType } from "@ext/markdown/elements/question/types";
import { parseShowIf } from "@ext/quiz/logic/showIf";
import type { JSONContent } from "@tiptap/core";

const getNodeText = (node: JSONContent): string =>
	typeof node?.text === "string" ? node.text : (node?.content ?? []).map(getNodeText).join("");

const getFieldSettings = (attrs: Record<string, unknown>): Partial<StoredAnswer> => {
	const settings: Partial<StoredAnswer> = {};
	if (typeof attrs.label === "string" && attrs.label) settings.label = attrs.label;
	if (attrs.width) settings.width = attrs.width as StoredAnswer["width"];
	if (attrs.format) settings.format = attrs.format as StoredAnswer["format"];
	if (attrs.required === false) settings.required = false;
	if (typeof attrs.placeholder === "string" && attrs.placeholder) settings.placeholder = attrs.placeholder;
	if (typeof attrs.pattern === "string" && attrs.pattern) settings.pattern = attrs.pattern;
	if (typeof attrs.minLength === "number") settings.minLength = attrs.minLength;
	if (typeof attrs.maxLength === "number") settings.maxLength = attrs.maxLength;
	return settings;
};

export const getStoredQuestionsByContent = (tree: JSONContent) => {
	const questions: Record<string, StoredQuestion> = {};
	let order = 0;

	const recursiveGetQuestions = (node: JSONContent) => {
		if (node?.type === "question") {
			questions[node.attrs.id] = {
				id: node.attrs.id,
				order: order++,
				title: getNodeText(node.content?.[0]),
				type: node.attrs.type as QuestionType,
				answers: node.content.reduce((acc: Record<string, StoredAnswer>, answer: JSONContent) => {
					if (answer?.type !== "questionAnswer") return acc;

					acc[answer.attrs.answerId] = {
						id: answer.attrs.answerId,
						title: getNodeText(answer.content?.[0]),
						value: false,
						showIf: parseShowIf(answer.attrs.showIf),
						...getFieldSettings(answer.attrs),
					};
					return acc;
				}, {}),
				selectedAnswers: {},
				isRequired: node.attrs.required ?? false,
				multiple: node.attrs.multiple ?? false,
				range: node.attrs.range ?? false,
				showIf: parseShowIf(node.attrs.showIf),
				...pickReaderSettings(node.attrs),
			};
		}

		node?.content?.forEach(recursiveGetQuestions);
	};

	recursiveGetQuestions(tree);
	return questions;
};
