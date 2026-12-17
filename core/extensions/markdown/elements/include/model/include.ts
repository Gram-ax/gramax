import { type Schema, SchemaType } from "../../../core/render/logic/Markdoc/index";

export const include: Schema = {
	render: "Include",
	attributes: {
		path: { type: String },
		gratings: { type: String },
	},
	type: SchemaType.block,
};
