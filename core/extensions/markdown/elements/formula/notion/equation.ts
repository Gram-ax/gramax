import type NotionNodeConverter from "@ext/notion/model/NotionNodeConverter";

const equation: NotionNodeConverter = (equationNode) => {
	if (!equationNode?.plain_text)
		return {
			type: "formulaBlock",
			attrs: { markupAttrs: { content: `$$${equationNode[equationNode.type].expression}$$` } },
		};

	return { type: "formula", attrs: { markupAttrs: { content: `$${equationNode.plain_text}$` } } };
};

export default equation;
