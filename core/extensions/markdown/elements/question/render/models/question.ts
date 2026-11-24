import { type Config, type Node, type Schema, SchemaType, Tag } from "@ext/markdown/core/render/logic/Markdoc";
import { renderName } from "@ext/markdown/elements/question/consts";

export function question(): Schema {
	return {
		render: renderName,
		selfClosing: false,
		attributes: {
			id: { type: String },
			type: { type: String },
			required: { type: Boolean },
			multiple: { type: Boolean },
			range: { type: Boolean },
			showIf: { type: String },
			min: { type: Number },
			max: { type: Number },
			step: { type: Number },
			unit: { type: String },
			correct: { type: Number },
			tolerance: { type: Number },
			minLabel: { type: String },
			maxLabel: { type: String },
		},
		type: SchemaType.block,
		transform: async (node: Node, config: Config) => {
			const { correct: _correct, tolerance: _tolerance, ...attributes } = node.attributes;
			return new Tag("Question", attributes, await node.transformChildren(config));
		},
	};
}
