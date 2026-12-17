import type { WorkspaceConfig } from "../WorkspaceConfig";

export const canUseWidgetResources = (
	workspace: Pick<WorkspaceConfig, "enterprise" | "enterpriseCloud"> | null | undefined,
) =>
	!workspace?.enterprise?.gesUrl ||
	Boolean(workspace.enterpriseCloud?.url) ||
	workspace.enterprise.widgetResourcesEnabled === true;
