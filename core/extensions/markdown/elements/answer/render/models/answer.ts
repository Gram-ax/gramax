import { type Schema, SchemaType } from "@ext/markdown/core/render/logic/Markdoc";

export function questionAnswer(): Schema {
	return {
		render: "QuestionAnswer",
		selfClosing: false,
		attributes: {
			questionId: { type: String },
			correct: { type: Boolean },
			type: { type: String },
			answerId: { type: String },
			showIf: { type: String },
		},
		type: SchemaType.block,
	};
}
