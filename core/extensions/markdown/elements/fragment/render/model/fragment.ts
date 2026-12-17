import { type Schema, SchemaType } from "../../../../core/render/logic/Markdoc/index";

export const fragment: Schema = {
	render: "Fragment",
	type: SchemaType.block,
	attributes: { id: { type: String } },
};
