import { type Schema, SchemaType } from "@ext/markdown/core/render/logic/Markdoc";

export const inlineProperty: Schema = {
	render: "Inline-property",
	type: SchemaType.inline,
	attributes: {
		bind: { type: String },
	},
};
