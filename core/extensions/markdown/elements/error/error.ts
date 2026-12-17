import { type Schema, SchemaType } from "../../core/render/logic/Markdoc/index";

export const error: Schema = {
	render: "Error",
	attributes: {
		message: { type: String },
		stack: { type: String },
	},
	selfClosing: false,
	type: SchemaType.block,
};
