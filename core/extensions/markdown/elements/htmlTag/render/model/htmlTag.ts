import { type Schema, SchemaType } from "@ext/markdown/core/render/logic/Markdoc";

export const inlineHtmlTag: Schema = {
	render: "InlineHtmlTag",
	attributes: {
		name: { type: String },
		attributes: { type: Array },
	},
	selfClosing: false,
	type: SchemaType.inline,
};

export const blockHtmlTag: Schema = {
	render: "BlockHtmlTag",
	attributes: {
		name: { type: String },
		attributes: { type: Array },
	},
	selfClosing: false,
	type: SchemaType.block,
};

export const blockWithInlineHtmlTag: Schema = {
	render: "BlockWithInlineHtmlTag",
	attributes: {
		name: { type: String },
		attributes: { type: Array },
	},
	selfClosing: false,
	type: SchemaType.block,
};

export const selfClosingHtmlTag: Schema = {
	render: "SelfClosingHtmlTag",
	attributes: {
		name: { type: String },
		attributes: { type: Array },
	},
	selfClosing: true,
	type: SchemaType.inline,
};

export const inlineHtmlTagComponent: Schema = {
	render: "inlineHtmlTagComponent",
	attributes: {
		content: { type: Object },
	},
	selfClosing: true,
	type: SchemaType.inline,
};

export const blockHtmlTagComponent: Schema = {
	render: "blockHtmlTagComponent",
	attributes: {
		content: { type: Object },
	},
	selfClosing: true,
	type: SchemaType.inline,
};
