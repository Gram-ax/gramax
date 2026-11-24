import {
	type Node,
	type RenderableTreeNodes,
	type Schema,
	SchemaType,
	Tag,
} from "../../../../core/render/logic/Markdoc/index";
import getDiagramTagByFence from "../../../diagrams/logic/getDiagramTag";
import isFenceDiagramLang from "../../../diagrams/logic/isFenceDiagramLang";

export const fence: Schema = {
	render: "Fence",
	attributes: {
		language: { type: String },
		value: { type: String },
	},
	type: SchemaType.block,
	transform: (node: Node): RenderableTreeNodes => {
		const lang = node.attributes.language;
		const content = node.attributes.content;
		if (isFenceDiagramLang(lang, content)) return getDiagramTagByFence(lang, content);
		return new Tag("Fence", { lang: lang, value: content });
	},
};
