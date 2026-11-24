import type YamlFileConfig from "@core/utils/YamlFileConfig";
import type { WorkspaceConfig } from "@ext/workspace/WorkspaceConfig";

/** The workspace.yaml on a server's volume keeps the GES address it was first written with (the file wins over the
 * defaults); sign-in follows GES_URL, so the workspace must follow it too or its GES features talk to the old address. */
export const pinWorkspaceGesUrl = async (yaml: YamlFileConfig<WorkspaceConfig>, gesUrl: string) => {
	const enterprise = yaml.get("enterprise");
	if (enterprise?.gesUrl === gesUrl) return;

	yaml.set("enterprise", { ...enterprise, gesUrl });
	await yaml.save();
};
