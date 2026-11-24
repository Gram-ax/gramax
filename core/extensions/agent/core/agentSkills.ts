import type { CommandTree } from "@app/commands";
import type Application from "@app/types/Application";
import type Context from "@core/Context/Context";
import { addEvent, Level, traced } from "@ext/loggers/opentelemetry";
import { type ListedTool, workspaceToolsServer } from "@ext/workspaceTools"; // workspace-tools seam
import type { AgentSkill } from "../prompts/skills/skill";
import { systemSkills } from "../prompts/skills/system-skills";
import { agentConfig } from "./agentConfig";
import { getAgentMode } from "./agentMode";
import AgentResourcesProvider, { toAgentSkill } from "./agentResourcesProvider";

// Not in agentResourcesProvider: Catalog imports that module early, and importing the workspace tools from there
// makes the web bundle evaluate GitlabSourceAPI before the class it extends.
const listWorkspaceSkills = (app: Application, ctx: Context) =>
	workspaceToolsServer.listTools(app.wm.current(), ctx.user, "skill"); // workspace-tools seam

const toWorkspaceSkill = async (
	app: Application,
	ctx: Context,
	commands: CommandTree,
	{ id, article, owner }: ListedTool,
	sessionId?: string,
): Promise<AgentSkill> => ({
	...(await toAgentSkill(
		app,
		ctx,
		commands,
		owner,
		article,
		article.getTitle(),
		agentConfig.workspacePrefix,
		sessionId,
	)),
	id,
});

export const getWorkspaceSkills = (app: Application, ctx: Context, commands: CommandTree): Promise<AgentSkill[]> =>
	traced("agent-workspace-skills", { level: Level.Internal, omitResult: true }, async () => {
		if (getAgentMode() === "readOnly") return [];

		// These skills join every chat of the workspace: one that cannot be read must not fail them all.
		const skills: AgentSkill[] = [];
		try {
			for (const tool of await listWorkspaceSkills(app, ctx)) {
				try {
					skills.push(await toWorkspaceSkill(app, ctx, commands, tool));
				} catch (e) {
					addEvent("unreadable", Level.Important, { skill: tool.id, error: String(e) });
				}
			}
		} catch (e) {
			addEvent("unlisted", Level.Important, { error: String(e) });
		}
		return skills;
	});

export const getSkill = async (
	app: Application,
	ctx: Context,
	commands: CommandTree,
	catalogName: string,
	itemPath: string,
	sessionId?: string,
): Promise<AgentSkill | null> => {
	if (getAgentMode() === "readOnly" || !AgentResourcesProvider.isSkillItemPath(itemPath)) return null;

	if (AgentResourcesProvider.isSystemCatalog(catalogName)) {
		return systemSkills.find((skill) => skill.itemPath === itemPath) ?? null;
	}

	if (AgentResourcesProvider.isWorkspaceCatalog(catalogName)) {
		const skillName = AgentResourcesProvider.skillNameFromItemPath(itemPath);
		const tools = await listWorkspaceSkills(app, ctx);
		const tool =
			tools.find(({ article }) => article.getTitle() === skillName) ?? tools.find(({ id }) => id === skillName);
		return tool ? toWorkspaceSkill(app, ctx, commands, tool, sessionId) : null;
	}

	const catalog = await app.wm.current().getCatalog(catalogName, ctx);
	if (!catalog) return null;

	return catalog.customProviders.agentResourcesProvider.getSkillByItemPath(app, ctx, commands, itemPath, sessionId);
};
