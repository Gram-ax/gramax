import t from "@ext/localization/locale/translate";
import type { ToolsTreeNode, ToolsType } from "../../model/types";

export const disabledReason = (node: ToolsTreeNode, type: ToolsType): string | null =>
	node.selectable ? null : t(`workspace-tools.disabled-empty.${type}`);
