import type { Schema } from "../../../../core/render/logic/Markdoc/index";

export const icon: Schema = {
	render: "Icon",
	attributes: { code: { type: String }, color: { type: String } },
};
