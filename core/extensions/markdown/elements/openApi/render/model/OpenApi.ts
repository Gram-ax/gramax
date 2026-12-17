import { type Schema, SchemaType } from "../../../../core/render/logic/Markdoc/index";

export const OpenApi: Schema = {
	render: "OpenApi",
	attributes: {
		src: { type: String },
		showSchemas: { type: String },
		/** What `showSchemas` was called before it said what it does. */
		flag: { type: String },
		showInfo: { type: String },
	},
	type: SchemaType.block,
};
