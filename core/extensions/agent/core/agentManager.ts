import type { AppConfig } from "@app/config/AppConfig";
import { STORAGE_DIR_NAME } from "@app/config/const";
import { getExecutingEnvironment } from "@app/resolveModule/env";
import DiskFileProvider from "@core/FileProvider/DiskFileProvider/DiskFileProvider";
import Path from "@core/FileProvider/Path/Path";
import { isEditorInstance } from "@core-ui/utils/isEditorInstance";
import type { AgentBrowserHost } from "../browser/browserHost";
import { createAgentBrowserHost } from "../browser/createAgentBrowserHost";
import { AgentLlmClient, type AgentLlmEndpoint } from "../llm";
import { AgentSecretStore } from "../mcp/agentSecretStore";
import { AgentToolRegistry } from "../mcp/registry";
import { AgentFileStore } from "./agentFileStore";
import { getPortalAgentConfig } from "./agentPortal";
import { AgentAttachmentStore } from "./attachmentStore";
import { getPortalAgentState, toPortalEndpoint } from "./portalEndpoint";
import type { AgentSession } from "./session";
import { AgentSessionStore } from "./sessionStore";

const migration = async (rootPath: Path, oldPath: Path, newPath: Path) => {
	const fp = new DiskFileProvider(rootPath);
	const targetPath = rootPath.join(newPath);

	if (await fp.exists(newPath)) return rootPath.join(newPath);
	if (await fp.exists(oldPath)) await fp.move(oldPath, newPath);

	return targetPath;
};

export default class AgentManager {
	readonly fileStore: AgentFileStore;
	readonly sessions: AgentSessionStore;
	readonly secrets: AgentSecretStore;
	readonly attachments: AgentAttachmentStore;
	readonly toolRegistry: AgentToolRegistry;
	readonly browserHost: AgentBrowserHost;

	private constructor(config: AppConfig, agentDataPath: Path) {
		this.fileStore = new AgentFileStore(agentDataPath);
		this.sessions = new AgentSessionStore(this.fileStore, getExecutingEnvironment() !== "docportal");
		this.secrets = new AgentSecretStore(config);
		this.attachments = new AgentAttachmentStore(this.fileStore);
		this.toolRegistry = new AgentToolRegistry();
		this.browserHost = createAgentBrowserHost();
	}

	static async create(config: AppConfig): Promise<AgentManager> {
		const rootPath = config.paths.data;
		const newAgentDataPath = new Path(`${STORAGE_DIR_NAME}/.agent`);
		// Only editors used the legacy agent directory.
		const agentDataPath = isEditorInstance()
			? await migration(rootPath, new Path("agent"), newAgentDataPath)
			: rootPath.join(newAgentDataPath);

		return new AgentManager(config, agentDataPath);
	}

	getLlmClient(endpoint: AgentLlmEndpoint): AgentLlmClient {
		return AgentLlmClient.create(endpoint);
	}

	async prepareSessionLlmClient(session: AgentSession, endpoint: AgentLlmEndpoint): Promise<AgentLlmClient> {
		const portalConfig = getPortalAgentConfig();
		let llmEndpoint = endpoint;
		if (getExecutingEnvironment() === "docportal") {
			const state = await getPortalAgentState(portalConfig);
			llmEndpoint = toPortalEndpoint(portalConfig, state.model, state.imageRecognitionModel);
		}
		session.lastUsedModel =
			llmEndpoint.kind === "direct"
				? null
				: {
						type: llmEndpoint.modelType,
						name: llmEndpoint.modelName,
						reasoningEffort: llmEndpoint.reasoningEffort,
					};
		return this.getLlmClient(llmEndpoint);
	}
}
