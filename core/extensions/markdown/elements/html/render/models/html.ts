import { type Schema, SchemaType } from "@ext/markdown/core/render/logic/Markdoc";

export const html: Schema = {
	render: "Html",
	attributes: {
		mode: { type: String },
		content: { type: String },
		scale: { type: String },
	},
	selfClosing: false,
	type: SchemaType.block,
};
