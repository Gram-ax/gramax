import type { WorkspaceToolsState } from "../../model/types";

export const toolsState = (
	patch: Partial<Extract<WorkspaceToolsState, { enabled: true }>> = {},
): WorkspaceToolsState => ({
	enabled: true,
	catalogName: "workspace-tools",
	status: "ready",
	onDisk: true,
	unpublished: 0,
	links: {
		catalog: "/workspace-tools",
		fragments: "/workspace-tools/fragments",
		templates: "/workspace-tools/templates",
	},
	...patch,
});

export const answer = <T>(value: T) => ({ ok: true as const, value });
