import { type Config, type Node, type Schema, SchemaType, Tag } from "@ext/markdown/core/render/logic/Markdoc";

export function questionColumn(): Schema {
	return {
		render: "QuestionColumn",
		selfClosing: false,
		attributes: { columnId: { type: String } },
		type: SchemaType.block,
		transform: async (node: Node, config: Config) =>
			new Tag("QuestionColumn", { columnId: node.attributes.columnId }, await node.transformChildren(config)),
	};
}
