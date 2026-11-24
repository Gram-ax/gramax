import { type Config, type Node, type Schema, SchemaType, Tag } from "@ext/markdown/core/render/logic/Markdoc";

export function questionAnswer(): Schema {
	return {
		render: "QuestionAnswer",
		selfClosing: false,
		attributes: {
			questionId: { type: String },
			correct: { type: Boolean },
			type: { type: String },
			answerId: { type: String },
			showIf: { type: String },
		},
		type: SchemaType.block,
		transform: async (node: Node, config: Config) => {
			return new Tag(
				"QuestionAnswer",
				{
					type: node.attributes.type,
					answerId: node.attributes.answerId,
					showIf: node.attributes.showIf,
				},
				await node.transformChildren(config),
			);
		},
	};
}
