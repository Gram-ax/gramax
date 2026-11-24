import type { ToolsTreeNode, ToolsType } from "../../model/types";
import { useToolsView } from "./useToolsView";

const findById = (nodes: ToolsTreeNode[], id: string): ToolsTreeNode | undefined => {
	for (const node of nodes) {
		if (node.id === id) return node;
		const nested = findById(node.children, id);
		if (nested) return nested;
	}
};

export const useToolTitle = (type: ToolsType, id: string): string | undefined => {
	const view = useToolsView(type);
	return id && view.kind === "tree" ? findById(view.nodes, id)?.title : undefined;
};
