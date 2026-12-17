import { type CustomAttributeType, type Schema, SchemaType } from "../../../../core/render/logic/Markdoc/index";

export const tabs: Schema = {
	render: "tabs",
	attributes: {
		childAttrs: {
			type: {} as CustomAttributeType,
		},
	},
	selfClosing: false,
	type: SchemaType.block,
};

export const tab: Schema = {
	render: "tab",
	attributes: {
		name: { type: String },
		icon: { type: String },
		tag: { type: String },
		property: { type: {} as CustomAttributeType },
	},
	selfClosing: false,
	type: SchemaType.block,
};
