import { type Schema, SchemaType } from "../../../../core/render/logic/Markdoc/index";

export const fence: Schema = {
	render: "Fence",
	attributes: {
		language: { type: String },
		value: { type: String },
	},
	type: SchemaType.block,
};
