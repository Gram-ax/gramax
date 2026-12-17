import type { Schema } from "../../../../core/render/logic/Markdoc";

export const color: Schema = {
	render: "Color",
	attributes: {
		color: { type: String },
	},
	selfClosing: false,
};
