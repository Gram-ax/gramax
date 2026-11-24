import { useCallback } from "react";
import type { ToolsType } from "../../model/types";
import { useWorkspaceToolsApi } from "../api/workspaceToolsApi";
import { findToolByName } from "../tree/findToolByName";
import { useWorkspaceToolsActions } from "./useWorkspaceToolsActions";

export const useOpenTool = (type: ToolsType) => {
	const { openTool } = useWorkspaceToolsActions();
	return useCallback((id: string) => void openTool(type, id), [openTool, type]);
};

/** Opens a tool named as the agent names it; one the tree does not hold opens its group. */
export const useOpenNamedTool = (type: ToolsType) => {
	const api = useWorkspaceToolsApi();
	const { openTool } = useWorkspaceToolsActions();
	return useCallback(
		async (name: string) => {
			const tree = await api.getTree(type);
			const tool = tree.ok ? findToolByName(tree.value, name) : undefined;
			await openTool(type, tool?.id ?? name);
		},
		[api, openTool, type],
	);
};
