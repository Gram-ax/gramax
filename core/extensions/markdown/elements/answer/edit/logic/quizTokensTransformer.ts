import type TokenTransformerFunc from "@ext/markdown/core/edit/logic/Prosemirror/TokenTransformerFunc";
import type { Token } from "@ext/markdown/core/render/logic/Markdoc";
import type { FieldFormat, FieldWidth } from "@ext/markdown/elements/answer/types";
import { parseSettingAttrs } from "@ext/markdown/elements/question/logic/questionAttrs";
import {
	getAnswerType,
	hasEditableAnswers,
	hasOptions,
} from "@ext/markdown/elements/question/logic/questionTypeTraits";
import type { MatrixColumn, QuestionType } from "@ext/markdown/elements/question/types";
import { parseShowIf } from "@ext/quiz/logic/showIf";
import { decodePatternAttr } from "./patternAttr";

const getAttrs = (token) => {
	if (!token.attrs) return {};
	if (Array.isArray(token.attrs) && Array.isArray(token.attrs[0])) {
		const entries = token.attrs;
		return Object.fromEntries(entries);
	}
	return token.attrs || {};
};

interface QuizTokenIndex {
	answerIndexesByQuestion: Map<number, number[]>;
	questionIndexByAnswer: Map<number, number>;
	uniqueIdByToken: Map<number, string>;
	columnsByQuestion: Map<number, MatrixColumn[]>;
	columnTokens: Set<number>;
}

// A copied question or answer keeps its id in the markdown, and old answers may have none.
// The reader keys selections by these ids, so every duplicate or missing one gets a stable fallback.
const getUniqueIds = (tokens: Token[], answerIndexesByQuestion: Map<number, number[]>): Map<number, string> => {
	const uniqueIdByToken = new Map<number, string>();
	const used = new Set<string>();
	const reserved = new Set<string>();
	answerIndexesByQuestion.forEach((answerIndexes, questionIndex) => {
		for (const index of [questionIndex, ...answerIndexes]) {
			const id = getAttrs(tokens[index])[index === questionIndex ? "id" : "answerId"];
			if (typeof id === "string" && id) reserved.add(id);
		}
	});

	const take = (tokenIndex: number, id: unknown, fallback: string) => {
		const ownId = typeof id === "string" && id ? id : null;
		let uniqueId = ownId && !used.has(ownId) ? ownId : null;
		for (let n = 1; !uniqueId; n++) {
			const candidate = `${ownId ?? fallback}-${n}`;
			if (!used.has(candidate) && !reserved.has(candidate)) uniqueId = candidate;
		}
		used.add(uniqueId);
		uniqueIdByToken.set(tokenIndex, uniqueId);
		return uniqueId;
	};

	answerIndexesByQuestion.forEach((answerIndexes, questionIndex) => {
		const questionId = take(questionIndex, getAttrs(tokens[questionIndex]).id, "question");
		for (const answerIndex of answerIndexes) {
			take(answerIndex, getAttrs(tokens[answerIndex]).answerId, `${questionId}-answer`);
		}
	});

	return uniqueIdByToken;
};

const quizTokenIndexes = new WeakMap<Token[], QuizTokenIndex>();

const getQuizTokenIndex = (tokens: Token[]): QuizTokenIndex => {
	const cached = quizTokenIndexes.get(tokens);
	if (cached) return cached;

	const answerIndexesByQuestion = new Map<number, number[]>();
	const questionIndexByAnswer = new Map<number, number>();
	const columnsByQuestion = new Map<number, MatrixColumn[]>();
	const columnTokens = new Set<number>();
	const questionStack: number[] = [];

	for (let index = 0; index < tokens.length; index++) {
		const token = tokens[index];
		if (token.type === "questionColumn_open") {
			const questionIndex = questionStack.at(-1);
			const open = index;
			let title = "";
			while (index < tokens.length && tokens[index].type !== "questionColumn_close") {
				if (tokens[index].type === "inline") title += tokens[index].content ?? "";
				columnTokens.add(index++);
			}
			columnTokens.add(index);
			if (questionIndex === undefined) continue;
			const column = { id: String(getAttrs(tokens[open]).columnId ?? `column-${open}`), title: title.trim() };
			columnsByQuestion.set(questionIndex, [...(columnsByQuestion.get(questionIndex) ?? []), column]);
		} else if (token.type === "question_open") {
			questionStack.push(index);
			answerIndexesByQuestion.set(index, []);
		} else if (token.type === "question_close") {
			questionStack.pop();
		} else if (token.type === "questionAnswer_open") {
			const questionIndex = questionStack.at(-1);
			if (questionIndex !== undefined) {
				questionIndexByAnswer.set(index, questionIndex);
				answerIndexesByQuestion.get(questionIndex)?.push(index);
			}
		}
	}

	const index = {
		answerIndexesByQuestion,
		questionIndexByAnswer,
		uniqueIdByToken: getUniqueIds(tokens, answerIndexesByQuestion),
		columnsByQuestion,
		columnTokens,
	};
	quizTokenIndexes.set(tokens, index);
	return index;
};

const parseNumberAttr = (value: unknown): number | null => {
	if (typeof value === "number") return Number.isFinite(value) ? value : null;
	if (typeof value !== "string" || !value.trim()) return null;
	const parsed = Number(value);
	return Number.isFinite(parsed) ? parsed : null;
};

const FIELD_WIDTHS = new Set<FieldWidth>(["full", "1/2", "1/3", "1/4"]);
const FIELD_FORMATS = new Set<FieldFormat>(["any", "email", "phone", "url"]);

const parseFieldAttrs = (questionType: QuestionType, attrs: Record<string, unknown>) => {
	const required = attrs.required === "false" || attrs.required === false ? false : null;
	if (questionType !== "text") {
		return {
			label: null,
			width: null,
			format: null,
			required,
			placeholder: null,
			pattern: null,
			minLength: null,
			maxLength: null,
		};
	}
	return {
		label: typeof attrs.label === "string" && attrs.label ? attrs.label : null,
		width: FIELD_WIDTHS.has(attrs.width as FieldWidth) ? attrs.width : null,
		format: FIELD_FORMATS.has(attrs.format as FieldFormat) ? attrs.format : null,
		required,
		placeholder: typeof attrs.placeholder === "string" && attrs.placeholder ? attrs.placeholder : null,
		pattern: typeof attrs.pattern === "string" && attrs.pattern ? decodePatternAttr(attrs.pattern) : null,
		minLength: parseNumberAttr(attrs.minLength),
		maxLength: parseNumberAttr(attrs.maxLength),
	};
};

const getTokenTitle = (tokens: Token[], openIndex: number): string => {
	if (tokens[openIndex + 1]?.type !== "paragraph_open") return "";
	const textToken = tokens[openIndex + 2];
	if (textToken?.type !== "inline" && textToken?.type !== "text") return "";
	return typeof textToken.content === "string" ? textToken.content : "";
};

const quizTokensTransformer: TokenTransformerFunc = ({ token, tokens, id }) => {
	if (token.type.startsWith("questionColumn_") || getQuizTokenIndex(tokens).columnTokens.has(id)) return [];

	if (token.type === "questionAnswer_open") {
		const attrs = getAttrs(token);
		const quizTokenIndex = getQuizTokenIndex(tokens);
		const questionIndex = quizTokenIndex.questionIndexByAnswer.get(id);

		if (questionIndex === undefined) return;
		const parent = tokens[questionIndex];
		const parentAttrs = getAttrs(parent);
		const questionType = parentAttrs.type as QuestionType;
		const type = getAnswerType(questionType, parentAttrs.multiple === "true");
		const withOptions = hasOptions(questionType);
		const isNullAnswers = parentAttrs.isNullAnswers;

		const correctValue = withOptions ? (isNullAnswers ? null : attrs.correct === "true") : null;

		return {
			...token,
			attrs: {
				...attrs,
				answerId: quizTokenIndex.uniqueIdByToken.get(id),
				title: hasEditableAnswers(questionType) ? getTokenTitle(tokens, id) : "",
				type,
				questionId: quizTokenIndex.uniqueIdByToken.get(questionIndex),
				correct: correctValue,
				showIf: parseShowIf(attrs.showIf) ?? null,
				correctPosition: questionType === "ranking" ? parseNumberAttr(attrs.correctPosition) : null,
				correctColumn:
					questionType === "matrix" && typeof attrs.correct === "string" && attrs.correct
						? attrs.correct
						: null,
				...parseFieldAttrs(questionType, attrs),
			},
		};
	}

	if (token.type === "question_open") {
		const attrs = getAttrs(token);

		const quizTokenIndex = getQuizTokenIndex(tokens);
		const answerIndexes = quizTokenIndex.answerIndexesByQuestion.get(id) ?? [];
		const questionId = quizTokenIndex.uniqueIdByToken.get(id) ?? attrs.id;
		let hasCorrectAnswers = false;

		for (const answerIndex of answerIndexes) {
			const answerToken = tokens[answerIndex];
			const attrs = getAttrs(answerToken);
			if (attrs.correct === "true" || attrs.correct === true) {
				hasCorrectAnswers = true;
				break;
			}
		}

		tokens[id] = {
			...token,
			attrs: {
				...attrs,
				id: questionId,
				isNullAnswers: !hasCorrectAnswers,
			},
		};

		return {
			...token,
			attrs: {
				...attrs,
				id: questionId,
				title: getTokenTitle(tokens, id),
				isNullAnswers: !hasCorrectAnswers,
				required: attrs.required === "true",
				multiple: attrs.multiple === "true",
				range: attrs.range === "true",
				showIf: parseShowIf(attrs.showIf) ?? null,
				...parseSettingAttrs(attrs),
				columns: quizTokenIndex.columnsByQuestion.get(id) ?? attrs.columns ?? null,
			},
		};
	}
};

export default quizTokensTransformer;
