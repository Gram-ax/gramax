import { type Schema, SchemaType } from "../../../../core/render/logic/Markdoc/index";

export const scenario: Schema = {
	render: "scenario",
	attributes: {
		title: { type: String },
		display: { type: String },
		scale: { type: String },
	},
	selfClosing: false,
	type: SchemaType.block,
};

export const step: Schema = {
	render: "step",
	attributes: {
		id: { type: String },
		title: { type: String },
	},
	selfClosing: false,
	type: SchemaType.block,
};

export const choice: Schema = {
	render: "choice",
	attributes: {
		to: { type: String },
		text: { type: String },
	},
	selfClosing: true,
	type: SchemaType.block,
};
