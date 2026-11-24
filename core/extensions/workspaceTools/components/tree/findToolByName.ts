import type { ToolsTreeNode } from "../../model/types";

const selectable = (nodes: ToolsTreeNode[]): ToolsTreeNode[] =>
	nodes.flatMap((node) => (node.selectable ? [node] : selectable(node.children)));

/** As the agent reads a tool by name: a title first, then a file name, the first in tree order. */
export const findToolByName = (nodes: ToolsTreeNode[], name: string): ToolsTreeNode | undefined => {
	const tools = selectable(nodes);
	return tools.find((tool) => tool.title === name) ?? tools.find((tool) => tool.id === name);
};
