import type { Schema } from "../../../../core/render/logic/Markdoc/index";

export const link: Schema = {
	render: "Link",
	attributes: {
		href: { type: String },
	},
};
