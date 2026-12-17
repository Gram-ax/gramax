import type { Schema } from "../../../../core/render/logic/Markdoc";

export const highlight: Schema = {
	render: "Highlight",
	attributes: {
		color: { type: String },
	},
	selfClosing: false,
};
