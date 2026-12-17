import { type Schema, SchemaType } from "../../../core/render/logic/Markdoc/index";

export const dbDiagram: Schema = {
	render: "Db-diagram",
	attributes: {
		path: { type: String },
		tags: { type: String },
		moreTags: { type: String },
	},
	type: SchemaType.block,
};
