import { type Schema, SchemaType } from "@ext/markdown/core/render/logic/Markdoc";

export const alert: Schema = {
	render: "Alert",
	attributes: {
		type: { type: String },
		title: { type: String },
	},
	selfClosing: false,
	type: SchemaType.block,
};
