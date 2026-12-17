import type { Schema } from "../../../core/render/logic/Markdoc";

export const comment: Schema = {
	render: "Comment",
	selfClosing: false,
	attributes: {
		id: { type: String },
	},
};
