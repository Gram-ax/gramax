import type { RenderableTreeNode, RenderableTreeNodes } from "@ext/markdown/core/render/logic/Markdoc";
import { pickReaderSettings } from "@ext/markdown/elements/question/logic/questionAttrs";
import type { StoredAnswer, StoredQuestion } from "@ext/markdown/elements/question/render/logic/QuestionsStore";
import type { QuestionType } from "@ext/markdown/elements/question/types";
import { parseShowIf } from "@ext/quiz/logic/showIf";
import type { JSONContent } from "@tiptap/core";

// The docportal render tree holds Markdoc tags with string children; editor JSON holds nodes with `content`.
const getNodeText = (node: unknown): string => {
	if (typeof node === "string") return node;
	if (typeof node !== "object" || node === null) return "";
	if ("text" in node && typeof node.text === "string") return node.text;
	const children = "children" in node ? node.children : "content" in node ? node.content : undefined;
	return Array.isArray(children) ? children.map(getNodeText).join("") : "";
};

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

export const getStoredQuestionsByContent = (renderTree: RenderableTreeNodes) => {
	const questions: Record<string, StoredQuestion> = {};
	let order = 0;

	const recursiveGetQuestions = (node: RenderableTreeNodes | JSONContent | string) => {
		if (Array.isArray(node)) return node.forEach(recursiveGetQuestions);
		if (typeof node === "object" && "type" in node && node.type === "question") {
			questions[node.attrs.id] = {
				id: node.attrs.id,
				order: order++,
				title: getNodeText(node.content?.[0]),
				type: node.attrs.type as QuestionType,
				answers: node.content.reduce(
					(acc: Record<string, StoredAnswer>, answer: RenderableTreeNode | JSONContent) => {
						if (typeof answer !== "object" || !("attrs" in answer)) return acc;

						acc[answer.attrs.answerId] = {
							id: answer.attrs.answerId,
							title: getNodeText(answer.content?.[0]),
							value: false,
							showIf: parseShowIf(answer.attrs.showIf),
							...getFieldSettings(answer.attrs),
						};
						return acc;
					},
					{},
				),
				selectedAnswers: {},
				isRequired: node.attrs.required ?? false,
				multiple: node.attrs.multiple ?? false,
				range: node.attrs.range ?? false,
				showIf: parseShowIf(node.attrs.showIf),
				...pickReaderSettings(node.attrs),
			};
		}

		if (typeof node === "object") {
			const content = "children" in node ? node.children : node.content;
			if (!content) return;
			content.forEach((content: RenderableTreeNode | JSONContent | string) => {
				recursiveGetQuestions(content);
			});
		}
	};

	recursiveGetQuestions(renderTree);
	return questions;
};
