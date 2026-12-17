import { type Schema, SchemaType } from "@ext/markdown/core/render/logic/Markdoc";

export function questionColumn(): Schema {
	return {
		render: "QuestionColumn",
		selfClosing: false,
		attributes: { columnId: { type: String } },
		type: SchemaType.block,
	};
}
