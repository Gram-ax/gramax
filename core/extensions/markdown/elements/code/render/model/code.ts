import type { Schema } from "@ext/markdown/core/render/logic/Markdoc";

export const code: Schema = {
	render: "Code",
	attributes: {
		content: { type: String },
	},
};
