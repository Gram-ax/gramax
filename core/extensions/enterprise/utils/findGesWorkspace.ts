import type { ClientWorkspaceConfig } from "@ext/workspace/WorkspaceConfig";

export const findGesWorkspace = <T extends Pick<ClientWorkspaceConfig, "enterprise">>(
	workspaces: readonly T[],
	gesUrl: string | undefined,
): T | undefined => {
	if (!gesUrl) return;
	return workspaces.find((workspace) => workspace.enterprise?.gesUrl === gesUrl);
};
