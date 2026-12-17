import { type ReactNode, useState } from "react";
import type { ToolsType } from "../../model/types";
import { useWorkspaceToolsStore } from "../store/useWorkspaceToolsStore";
import { type PanelScope, PanelScopeSwitcher } from "./PanelScopeSwitcher";
import { WorkspaceToolsPanelContent } from "./WorkspaceToolsPanelContent";

export type PanelScopeResult = {
	value: PanelScope;
	switcher: ReactNode | null;
	content: ReactNode | null;
};

export const usePanelScope = (
	type: ToolsType,
	onSwitch: () => void,
	options?: { workspaceOnly?: boolean },
): PanelScopeResult => {
	const enabled = useWorkspaceToolsStore((store) => store.state.enabled);
	const workspaceOnly = !!options?.workspaceOnly;
	const [scope, setScope] = useState<PanelScope>(workspaceOnly ? "workspace" : "catalog");
	const [query, setQuery] = useState("");
	const value: PanelScope = workspaceOnly ? "workspace" : enabled ? scope : "catalog";

	const switchTo = (next: PanelScope) => {
		setScope(next);
		setQuery("");
		onSwitch();
	};

	return {
		value,
		switcher: !workspaceOnly && enabled ? <PanelScopeSwitcher onChange={switchTo} value={value} /> : null,
		content:
			value === "workspace" ? (
				<WorkspaceToolsPanelContent onQueryChange={setQuery} query={query} type={type} />
			) : null,
	};
};
