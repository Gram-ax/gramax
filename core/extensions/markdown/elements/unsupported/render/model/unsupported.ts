import { type Schema, SchemaType } from "@ext/markdown/core/render/logic/Markdoc";

export const unsupported: Schema = {
	render: "Unsupported",
	attributes: {
		source: { type: String },
		url: { type: String },
		type: { type: String },
		code: { type: String },
	},
	selfClosing: false,
	type: SchemaType.block,
};
