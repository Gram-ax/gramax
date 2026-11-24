import type SettingsResolver from "@ext/settings/logic/SettingsResolver";
import type { Workspace } from "@ext/workspace/Workspace";
import { statesEmptyService } from "./resolveWorkspaceServices";

/**
 * The git-proxy a web editor's git goes through in `workspace`. `resolveServices` layers workspace settings over the
 * app ones, but a deliberately empty endpoint survives only in the legacy `services` block: the settings migration
 * maps URLs and drops empty ones.
 */
const resolveWorkspaceGitProxy = (settings: SettingsResolver, workspace?: Workspace | null): string | null => {
	if (statesEmptyService(workspace?.yaml().get("services")?.gitProxy)) return null;
	return settings.resolveServices(workspace)?.["git-proxy"]?.endpoint || null;
};

export default resolveWorkspaceGitProxy;
