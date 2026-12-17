import { type Schema, SchemaType } from "../../../core/render/logic/Markdoc/index";

export const image: Schema = {
	render: "Image",
	attributes: {
		src: { type: String },
		alt: { type: String },
		title: { type: String },
		crop: { type: String },
		scale: { type: String },
		objects: { type: String },
		width: { type: String },
		height: { type: String },
		float: { type: String },
		href: { type: String },
		renderSrc: { type: String },
	},
	type: SchemaType.block,
};
