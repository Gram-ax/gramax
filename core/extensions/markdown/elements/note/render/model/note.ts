import { type Schema, SchemaType } from "@ext/markdown/core/render/logic/Markdoc";

export const note: Schema = {
	render: "note",
	attributes: {
		type: { type: String },
		title: { type: String },
		collapsed: { type: Boolean, default: false },
	},
	selfClosing: false,
	type: SchemaType.block,
};
