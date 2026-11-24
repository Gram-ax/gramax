import { getExecutingEnvironment } from "@app/resolveModule/env";
import type SettingsResolver from "@ext/settings/logic/SettingsResolver";
import type { Workspace } from "@ext/workspace/Workspace";
import setWorkerProxy from "../../apps/web/src/logic/setWorkerProxy";
import resolveWorkspaceGitProxy from "./resolveWorkspaceGitProxy";

/**
 * The web worker keeps whatever proxy it is sent, so every workspace switch has to send one —
 * an empty workspace that sent nothing would keep the previous workspace's address and carry it
 * inside every git path.
 */
const applyWorkspaceServices = (settings: SettingsResolver, workspace?: Workspace | null): void => {
	if (getExecutingEnvironment() !== "web") return;
	setWorkerProxy(resolveWorkspaceGitProxy(settings, workspace));
};

export default applyWorkspaceServices;
