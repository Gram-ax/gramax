import type { Schema } from "../../../core/render/logic/Markdoc";

export const imgs = (orientation: string): Schema => ({
	render: `Img-${orientation}`,
	attributes: {
		imageFirst: { type: String },
		imageSecond: { type: String },
	},
});
