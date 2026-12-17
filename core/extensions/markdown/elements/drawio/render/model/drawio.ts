import { type Schema, SchemaType } from "../../../../core/render/logic/Markdoc/index";

export const drawio: Schema = {
	render: "Drawio",
	attributes: {
		path: { type: String },
		title: { type: String },
		width: { type: String },
		height: { type: String },
		scale: { type: String },
	},
	type: SchemaType.block,
};
