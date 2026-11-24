import { GROUP_FOLDER, type ToolsType } from "@ext/workspaceTools";

export const toolsType = (value: string): ToolsType => {
	if (!Object.keys(GROUP_FOLDER).includes(value)) throw new Error(`unknown workspace tools type '${value}'`);
	return value as ToolsType;
};
