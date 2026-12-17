import { type Schema, SchemaType } from "../../../core/render/logic/Markdoc/index";

const getMarkdocModel = (name: string): Schema => ({
	render: name,
	attributes: {
		path: { type: String },
		title: { type: String },
		width: { type: String },
		height: { type: String },
		float: { type: String },
		scale: { type: String },
	},
	type: SchemaType.block,
});

export default getMarkdocModel;
