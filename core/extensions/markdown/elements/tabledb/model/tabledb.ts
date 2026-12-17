import { type Schema, SchemaType } from "../../../core/render/logic/Markdoc/index";

export const tabledb: Schema = {
	render: "Db-table",
	attributes: {
		name: { type: String },
		path: { type: String },
	},
	type: SchemaType.block,
};
