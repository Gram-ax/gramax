import type { Schema } from "../../../core/render/logic/Markdoc/index";

export const formula: Schema = {
	render: "Formula",
	attributes: { content: { type: String }, latex: { type: String } },
};
