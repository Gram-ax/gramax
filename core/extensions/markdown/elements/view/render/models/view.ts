import { type Schema, SchemaType } from "@ext/markdown/core/render/logic/Markdoc";

export const view: Schema = {
	render: "View",
	attributes: {
		defs: { type: String },
		orderby: { type: String },
		groupby: { type: String },
		select: { type: String },
		display: { type: String },
	},
	type: SchemaType.block,
};
