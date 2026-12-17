import type { Schema } from "../../../core/render/logic/Markdoc/index";

export const term: Schema = {
	render: "Term",
	attributes: {
		code: { type: String },
		title: { type: String },
	},
};
