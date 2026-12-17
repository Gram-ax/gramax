import { type Schema, SchemaType } from "../../../../core/render/logic/Markdoc/index";

export const gallery: Schema = {
	render: "gallery",
	attributes: {
		view: { type: String },
		title: { type: String },
		scale: { type: String },
	},
	selfClosing: false,
	type: SchemaType.block,
};
