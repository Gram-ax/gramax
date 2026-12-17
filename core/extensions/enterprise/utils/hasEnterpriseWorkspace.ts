import { findGesWorkspace } from "@ext/enterprise/utils/findGesWorkspace";
import type { ClientWorkspaceConfig } from "@ext/workspace/WorkspaceConfig";

const hasEnterpriseWorkspace = (
	gesUrl: string | undefined,
	workspaces: Pick<ClientWorkspaceConfig, "enterprise">[],
): boolean => !!findGesWorkspace(workspaces, gesUrl);

export default hasEnterpriseWorkspace;
