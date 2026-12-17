import { type Schema, SchemaType } from "../../../../core/render/logic/Markdoc/index";

export const heading: Schema = {
	render: "Heading",
	attributes: {
		level: { type: Number },
		id: { type: String },
	},
	type: SchemaType.block,
};
