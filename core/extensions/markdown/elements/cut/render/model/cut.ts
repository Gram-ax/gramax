import { type Schema, SchemaType } from "../../../../core/render/logic/Markdoc/index";

export const cut: Schema = {
	render: "Cut",
	attributes: {
		text: { type: String },
		expanded: { type: String },
	},
	type: SchemaType.variable,
	selfClosing: false,
};
