import type PrivateParserContext from "@ext/markdown/core/Parser/ParserContext/PrivateParserContext";
import type { Answer } from "@ext/markdown/elements/answer/types";

const ANSWER_SETTINGS = [
	"correctPosition",
	"correctColumn",
	"label",
	"width",
	"format",
	"required",
	"placeholder",
	"pattern",
	"minLength",
	"maxLength",
] as const;

const getSettings = (attrs: Record<string, unknown>) =>
	Object.fromEntries(ANSWER_SETTINGS.map((key) => [key, attrs[key] ?? null]));

export const questionAnswerToken = (context?: PrivateParserContext) => ({
	block: "questionAnswer",
	getAttrs: (tok) => {
		const settings = getSettings(tok.attrs);
		const answer = {
			type: tok.attrs.type,
			questionId: tok.attrs.questionId,
			answerId: tok.attrs.answerId,
			correct: tok.attrs.correct,
			showIf: tok.attrs.showIf ?? null,
			...settings,
		};

		const question = context?.questions.get(tok.attrs.questionId);
		if (!question) return answer;

		const position = Object.keys(question.answers).length + 1;
		const derived =
			question.type === "ranking" && question.correctOrder && position <= (question.rankCount ?? position)
				? { correctPosition: position }
				: {};

		question.answers[tok.attrs.answerId] = {
			id: tok.attrs.answerId,
			title: tok.attrs.title,
			type: tok.attrs.type,
			correct: tok.attrs.correct,
			showIf: tok.attrs.showIf ?? undefined,
			...(Object.fromEntries(Object.entries(settings).filter(([, value]) => value !== null)) as Partial<Answer>),
			...derived,
		};

		return answer;
	},
});
