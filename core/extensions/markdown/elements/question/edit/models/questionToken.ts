import type PrivateParserContext from "@ext/markdown/core/Parser/ParserContext/PrivateParserContext";
import { editName } from "@ext/markdown/elements/question/consts";
import { pickSettings, QUESTION_SETTING_KEYS } from "@ext/markdown/elements/question/logic/questionAttrs";
import type { Question } from "@ext/markdown/elements/question/types";

export const questionToken = (context?: PrivateParserContext) => ({
	block: editName,
	getAttrs: (tok) => {
		const settings = Object.fromEntries(QUESTION_SETTING_KEYS.map((key) => [key, tok.attrs[key] ?? null]));
		const question: Question = {
			id: tok.attrs.id,
			title: tok.attrs.title,
			type: tok.attrs.type,
			required: tok.attrs.required,
			multiple: tok.attrs.multiple,
			range: tok.attrs.range,
			showIf: tok.attrs.showIf ?? undefined,
			...pickSettings(settings),
			answers: {},
		};
		if (context) context.questions.set(tok.attrs.id, question);
		return {
			id: tok.attrs.id,
			type: tok.attrs.type,
			required: tok.attrs.required,
			multiple: tok.attrs.multiple,
			range: tok.attrs.range,
			showIf: tok.attrs.showIf ?? null,
			...settings,
		};
	},
});
