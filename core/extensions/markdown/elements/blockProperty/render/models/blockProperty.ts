import { type Schema, SchemaType } from "@ext/markdown/core/render/logic/Markdoc";
import { renderName } from "@ext/markdown/elements/blockProperty/consts";

export const blockProperty: Schema = {
	render: renderName,
	type: SchemaType.block,
	selfClosing: false,
	attributes: {
		bind: { type: String },
		placeholder: { type: String },
	},
};
