import { type Schema, SchemaType } from "../../../../core/render/logic/Markdoc/index";

export const video: Schema = {
	render: "Video",
	attributes: {
		path: { type: String },
		title: { type: String },
		scale: { type: String },
		width: { type: String },
		height: { type: String },
		cover: { type: String },
		float: { type: String },
	},
	type: SchemaType.block,
};
