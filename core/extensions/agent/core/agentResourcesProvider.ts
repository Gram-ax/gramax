import type { CommandTree } from "@app/commands";
import { GRAMAX_DIRECTORY } from "@app/config/const";
import type Application from "@app/types/Application";
import type Context from "@core/Context/Context";
import type FileProvider from "@core/FileProvider/model/FileProvider";
import Path from "@core/FileProvider/Path/Path";
import type { Article, ArticleProps } from "@core/FileStructue/Article/Article";
import type { Catalog } from "@core/FileStructue/Catalog/Catalog";
import type FileStructure from "@core/FileStructue/FileStructure";
import ArticleProvider from "@ext/articleProvider/logic/ArticleProvider";
import assert from "assert";
import { AgentArticleParser, MarkdownDocumentParser } from "../mcp/parser";
import type { AgentSkill, UserAgentSkill } from "../prompts/skills/skill";
import { systemSkills } from "../prompts/skills/system-skills";
import { agentConfig } from "./agentConfig";
import { getAgentMode } from "./agentMode";

const SYSTEM_PROMPT_PATH = new Path(["agent", "system-prompt.md"]);
const AGENT_SKILLS_DIR = new Path(agentConfig.skillsDirectory);

const READ_ONLY_SYSTEM = "System catalog is read-only";
const READ_ONLY_WORKSPACE =
	"Workspace skills are read-only. Create a catalog skill instead, or ask the user to edit the skill in the shared materials catalog.";

export type { AgentSkill, UserAgentSkill } from "../prompts/skills/skill";

declare module "@ext/articleProvider/logic/ArticleProvider" {
	export enum ArticleProviders {
		agentSkill = "agentSkill",
	}
}

export default class AgentResourcesProvider extends ArticleProvider {
	constructor(fp: FileProvider, fs: FileStructure, catalog: Catalog) {
		super("agentSkill", fp, fs, catalog, AGENT_SKILLS_DIR);
		this._readOnCatalogRead();
	}

	public async getSkills(app: Application, ctx: Context, commands: CommandTree): Promise<UserAgentSkill[]> {
		const articles = await this.getItems<Article<ArticleProps>>(true);
		const skills: UserAgentSkill[] = [];
		for (const article of articles) {
			skills.push(await this._mapArticleToAgentSkill(app, ctx, commands, article));
		}
		return skills;
	}

	public async getSkillArticleByItemPath(itemPath: string): Promise<Article<ArticleProps> | null> {
		const skillName = AgentResourcesProvider.skillNameFromItemPath(itemPath);
		const articles = await this.getItems<Article<ArticleProps>>(true);
		return articles.find((item) => item.props.title === skillName || item.ref.path.name === skillName) ?? null;
	}

	public async getSkillArticleByPath(path: Path): Promise<Article<ArticleProps> | null> {
		const articles = await this.getItems<Article<ArticleProps>>(true);
		return articles.find((item) => item.ref.path.value === path.value) ?? null;
	}

	public async getSkillByItemPath(
		app: Application,
		ctx: Context,
		commands: CommandTree,
		itemPath: string,
		sessionId?: string,
	): Promise<AgentSkill | null> {
		const article = await this.getSkillArticleByItemPath(itemPath);
		if (!article) return null;
		return this._mapArticleToAgentSkill(app, ctx, commands, article, sessionId);
	}

	public async getSkillByName(
		app: Application,
		ctx: Context,
		commands: CommandTree,
		skillName: string,
	): Promise<AgentSkill | null> {
		return this.getSkillByItemPath(app, ctx, commands, AgentResourcesProvider.skillNametoItemPath(skillName));
	}

	public async getSystemPrompt(): Promise<string | null> {
		const promptPath = this._catalog.basePath.join(new Path([GRAMAX_DIRECTORY, SYSTEM_PROMPT_PATH.value]));
		if (!(await this._fp.exists(promptPath))) return null;

		const markdown = await this._fp.read(promptPath);
		const { content } = this._fs.parseMarkdown(markdown);
		const prompt = content.trim();
		return prompt || null;
	}

	public static isSystemCatalog(catalogName: string): boolean {
		return catalogName === agentConfig.systemPrefix;
	}

	public static isWorkspaceCatalog(catalogName: string): boolean {
		return catalogName === agentConfig.workspacePrefix;
	}

	public static readOnlyError(catalogName: string): string | null {
		if (AgentResourcesProvider.isSystemCatalog(catalogName)) return READ_ONLY_SYSTEM;
		if (AgentResourcesProvider.isWorkspaceCatalog(catalogName)) return READ_ONLY_WORKSPACE;
		return null;
	}

	public static isSkillItemPath(itemPath: string): boolean {
		return itemPath.includes(agentConfig.skillPrefix);
	}

	public static notFoundMessage(catalogName: string, itemPath: string): string {
		const isSystemSkill =
			getAgentMode() !== "readOnly" &&
			!AgentResourcesProvider.isSystemCatalog(catalogName) &&
			systemSkills.some((skill) => skill.itemPath === itemPath.trim());
		if (!isSystemSkill) return `Item not found: ${itemPath}`;
		return `Item not found: ${itemPath} is a system skill, read it with catalogName "${agentConfig.systemPrefix}"`;
	}

	public static skillNametoItemPath(skillName: string): string {
		return `${agentConfig.skillPrefix}/${skillName}`;
	}

	public static skillNameFromItemPath(itemPath: string): string {
		assert(AgentResourcesProvider.isSkillItemPath(itemPath), `itemPath is not a skill path`);
		return itemPath.split(`${agentConfig.skillPrefix}/`)[1];
	}

	private async _mapArticleToAgentSkill(
		app: Application,
		ctx: Context,
		commands: CommandTree,
		article: Article<ArticleProps>,
		sessionId?: string,
	): Promise<UserAgentSkill> {
		const name = article.props.title;
		const skill = await toAgentSkill(
			app,
			ctx,
			commands,
			this._catalog,
			article,
			name,
			this._catalog.name,
			sessionId,
		);
		return { ...skill, id: article.ref.path.name };
	}
}

export async function toAgentSkill(
	app: Application,
	ctx: Context,
	commands: CommandTree,
	owner: Catalog,
	article: Article,
	name: string,
	catalogName: string,
	sessionId?: string,
): Promise<AgentSkill> {
	const body = (await article.getContent()).trim();
	const { firstParagraph } = MarkdownDocumentParser.splitFirstParagraph(body);
	const parser = await AgentArticleParser.open(app, ctx, commands, owner.ctx(ctx), article, sessionId);

	return {
		name,
		itemPath: AgentResourcesProvider.skillNametoItemPath(name),
		catalogName,
		description: firstParagraph,
		content: await parser.getMarkdownForAgent(),
	};
}
