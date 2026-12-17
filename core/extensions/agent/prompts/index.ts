import type { CommandTree } from "@app/commands";
import type Application from "@app/types/Application";
import type Context from "@core/Context/Context";
import type { Catalog } from "@core/FileStructue/Catalog/Catalog";
import type { CatalogProps } from "@core/FileStructue/Catalog/CatalogProps";
import type ContextualCatalog from "@core/FileStructue/Catalog/ContextualCatalog";
import type { Item } from "@core/FileStructue/Item/Item";
import { logWarn } from "@ext/loggers/opentelemetry";
import { type Property, SystemProperties } from "@ext/properties/models";
import { agentConfig } from "../core/agentConfig";
import { getAgentMode } from "../core/agentMode";
import AgentResourcesProvider from "../core/agentResourcesProvider";
import { getWorkspaceSkills } from "../core/agentSkills";
import type { ChatAttachment } from "../core/attachmentStore";
import type { AgentEvent, AgentQuote } from "../core/events";
import { AgentFileHandler } from "../mcp/parser/agentFileHandler";
import { renderNavigationTree } from "../mcp/tools/getNavigation";
import { listAgentCatalogs } from "../mcp/tools/listCatalogs";
import { CatalogItemLookup } from "../mcp/utils/catalogPaths";
import { AGENT_PROMPT_MAP } from "./agentPromptMap";
import { MCP_PROMPT_MAP } from "./mcpPromptMap";
import type { AgentSkill } from "./skills/skill";
import { SKILL_PROMPT_MAP } from "./skills/skillPromptMap";
import { isDesktopSkillsAvailable, systemSkills } from "./skills/system-skills";

export function getToolsDescriptions() {
	return MCP_PROMPT_MAP;
}

function getDesktopSkillsDescription(names: string[]): string {
	if (!isDesktopSkillsAvailable) return AGENT_PROMPT_MAP.desktopSkillsUnavailable;
	const hasLoginSecret = names.some((name) => name.endsWith(".password"));
	return hasLoginSecret ? "" : AGENT_PROMPT_MAP.desktopSkillsSetup;
}

export function getSecretsDescription(names: string[] = []): string {
	const vars = names.map((name) => `\`\${${name}}\``).join(", ");
	return [
		`${AGENT_PROMPT_MAP.secretsPreamble} ${vars || "—"}.`,
		AGENT_PROMPT_MAP.secretsSettingsLink,
		getDesktopSkillsDescription(names),
	]
		.filter(Boolean)
		.join("\n");
}

export async function getAgentSkills(
	app: Application,
	ctx: Context,
	commands: CommandTree,
	catalogName?: string,
): Promise<AgentSkill[]> {
	if (getAgentMode() === "readOnly") return [];

	const workspaceSkills = await getWorkspaceSkills(app, ctx, commands);
	if (!catalogName) return workspaceSkills;
	const catalog = await app.wm.current().getCatalog(catalogName, ctx);
	if (!catalog) return workspaceSkills;

	const catalogSkills = await catalog.customProviders.agentResourcesProvider.getSkills(app, ctx, commands);
	return [...workspaceSkills, ...catalogSkills];
}

const isWorkspaceSkill = (skill: AgentSkill) => AgentResourcesProvider.isWorkspaceCatalog(skill.catalogName);

const skillLines = (catalogName: string, skills: AgentSkill[]) =>
	skills.map((skill) => `- ${catalogName}/${skill.itemPath}: ${skill.description}`).join("\n");

async function findReadableItem(app: Application, ctx: Context, catalogName?: string, itemPath?: string) {
	if (!catalogName || !itemPath) return null;
	const catalog = await CatalogItemLookup.getReadableCatalog(app, ctx, catalogName);
	if (!catalog) return null;
	const item = CatalogItemLookup.findItem(catalog, itemPath);
	if (!item || !CatalogItemLookup.canRead(ctx, catalog, item)) return null;
	return { catalog, item };
}

async function resolveItemContext(
	app: Application,
	ctx: Context,
	catalogName?: string,
	itemPath?: string,
): Promise<string | null> {
	const found = await findReadableItem(app, ctx, catalogName, itemPath);
	if (!found) return null;
	return JSON.stringify(CatalogItemLookup.fromCatalogItem(found.catalog, found.item).asAgentJSON(), null, 2);
}

function getBreadcrumbs(item: Item, root: Item): string[] {
	const titles: string[] = [];
	for (let parent = item.parent; parent && parent !== root; parent = parent.parent) {
		const title = parent.getTitle();
		if (title) titles.unshift(title);
	}
	return titles;
}

async function resolveOpenItemContext(
	app: Application,
	ctx: Context,
	catalogName?: string,
	itemPath?: string,
): Promise<string | null> {
	const found = await findReadableItem(app, ctx, catalogName, itemPath);
	if (!found) return null;
	const { catalog, item } = found;
	const lookup = CatalogItemLookup.fromCatalogItem(catalog, item).asAgentJSON();
	const breadcrumbs = getBreadcrumbs(item, catalog.getRootCategory());
	return JSON.stringify({ ...lookup, ...(breadcrumbs.length ? { breadcrumbs } : {}) }, null, 2);
}

export async function getOpenCatalogItemDescription(
	app: Application,
	ctx: Context,
	catalogName?: string,
	itemPath?: string,
): Promise<string> {
	const resolved = await resolveOpenItemContext(app, ctx, catalogName, itemPath);
	if (!resolved) return "";
	return `${AGENT_PROMPT_MAP.openItemPreamble}\n${resolved}`;
}

export async function getQuoteDescription(app: Application, ctx: Context, quote: AgentQuote): Promise<string> {
	const quotedText = quote.text
		.split("\n")
		.map((line) => `> ${line}`)
		.join("\n");

	if (!quote.catalogName) return `${AGENT_PROMPT_MAP.quotedTextPreamble}\n${quotedText}`;

	const articleContext =
		(await resolveItemContext(app, ctx, quote.catalogName, quote.itemPath)) ??
		JSON.stringify({ catalogName: quote.catalogName, itemPath: quote.itemPath ?? "" }, null, 2);
	return `${AGENT_PROMPT_MAP.quotedArticlePreamble}\n${articleContext}\n${AGENT_PROMPT_MAP.quotedFragmentLabel}\n${quotedText}`;
}

export async function getCurrentContextDescription(
	app: Application,
	ctx: Context,
	event: Pick<Extract<AgentEvent, { type: "user_message" }>, "openCatalogName" | "openItemPath" | "quote">,
): Promise<string> {
	const openItemDescription = await getOpenCatalogItemDescription(
		app,
		ctx,
		event.openCatalogName,
		event.openItemPath,
	);
	const quoteDescription = event.quote?.text ? await getQuoteDescription(app, ctx, event.quote) : "";
	return [openItemDescription, quoteDescription].filter(Boolean).join("\n\n");
}

function formatCatalogProperty(property: Property): string {
	const head = `- ${property.name} (id: ${property.id}, ${property.type})`;
	const values = property.values ?? [];
	return values.length ? `${head}: ${values.join(", ")}` : head;
}

export function getCatalogPropertiesDescription(props: CatalogProps | undefined): string {
	const properties = (props?.properties ?? []).filter((property) => !SystemProperties[property.id]);
	if (!properties.length) return "";

	const lines = properties.map(formatCatalogProperty);
	const filterProperty = properties.find((property) => property.id === props?.filterProperty);
	if (filterProperty) lines.push(`${AGENT_PROMPT_MAP.catalogFilterPropertyLabel} ${filterProperty.name}.`);

	return `${AGENT_PROMPT_MAP.catalogPropertiesPreamble}\n${lines.join("\n")}`;
}

export async function buildCatalogSnapshot(app: Application, ctx: Context, catalogName: string): Promise<string> {
	const catalog = await CatalogItemLookup.getReadableCatalog(app, ctx, catalogName);
	return catalog ? getOpenCatalogDescription(ctx, catalog) : "";
}

export function buildCatalogsListSnapshot(app: Application, ctx: Context): string {
	return `${AGENT_PROMPT_MAP.catalogsListPreamble}\n${getCatalogsList(app, ctx)}`;
}

export async function getCatalogSwitchDescription(
	app: Application,
	ctx: Context,
	commands: CommandTree,
	catalogName: string | undefined,
): Promise<string> {
	if (getAgentMode() === "readOnly") return "";
	if (!catalogName) return `${AGENT_PROMPT_MAP.switchedHomePreamble}\n${getCatalogsList(app, ctx)}`;

	const catalog = await CatalogItemLookup.getReadableCatalog(app, ctx, catalogName);
	if (!catalog) return "";
	const skills = await catalog.customProviders.agentResourcesProvider.getSkills(app, ctx, commands);
	return [
		`${AGENT_PROMPT_MAP.switchedCatalogPreamble}\n${getCatalogOverview(ctx, catalog)}`,
		getCatalogPropertiesDescription(catalog.props),
		getCatalogSkillsDescriptions(catalog.name, skills),
	]
		.filter(Boolean)
		.join("\n\n");
}

function getCatalogsList(app: Application, ctx: Context): string {
	return JSON.stringify(listAgentCatalogs(app, ctx), null, 2);
}

function getOpenCatalogDescription(ctx: Context, catalog: Catalog | ContextualCatalog): string {
	return `${AGENT_PROMPT_MAP.openCatalogPreamble}\n${getCatalogOverview(ctx, catalog)}`;
}

function getCatalogOverview(ctx: Context, catalog: Catalog | ContextualCatalog): string {
	const { title, description } = catalog.props;
	const header = JSON.stringify(
		{ catalogName: catalog.name, title: title ?? catalog.name, ...(description ? { description } : {}) },
		null,
		2,
	);
	const tree = renderNavigationTree(ctx, catalog, catalog.getRootCategory(), agentConfig.navigationDepthDefault);
	return `${header}\n${tree}`;
}

export async function getSystemPrompt(
	app: Application,
	ctx: Context,
	catalogName?: string,
	skills?: AgentSkill[],
	browserAllowed?: boolean,
	catalogSnapshot?: string,
): Promise<string> {
	if (getAgentMode() === "readOnly") return AGENT_PROMPT_MAP.systemReadOnly;

	let systemText: string = AGENT_PROMPT_MAP.system;
	let propertiesDescription = "";

	if (catalogName) {
		const catalogObj = await app.wm.current().getCatalog(catalogName, ctx);
		if (catalogObj) {
			const promptOverride = await catalogObj.customProviders.agentResourcesProvider.getSystemPrompt();
			systemText = promptOverride ?? AGENT_PROMPT_MAP.system;
			propertiesDescription = getCatalogPropertiesDescription(catalogObj.props);
		}
	}

	const skillsDescription = getAgentSkillsDescriptions(catalogName, skills);
	const secretsDescription = getSecretsDescription(Object.keys(app.agentManager.secrets.refs()));
	return [
		systemText,
		AGENT_PROMPT_MAP.currentDateHint,
		browserAllowed ? AGENT_PROMPT_MAP.browserPreamble : "",
		secretsDescription,
		catalogSnapshot,
		propertiesDescription,
		skillsDescription,
	]
		.filter(Boolean)
		.join("\n\n");
}

export function getAttachmentsDescription(attachments: ChatAttachment[] = []): string {
	const attachmentItems = attachments.filter(AgentFileHandler.isStored).map((attachment) => ({
		itemPath: AgentFileHandler.address(attachment.handle),
		originalFilename: attachment.originalFilename,
		...(attachment.voice && {
			voiceMessage: true,
			transcriptInMessage: attachment.voice.transcriptInMessage,
		}),
	}));
	if (!attachmentItems.length) return "";

	return `${AGENT_PROMPT_MAP.attachmentsPreamble}\n${JSON.stringify(attachmentItems, null, 2)}`;
}

function getSystemSkillsDescriptions(): string {
	const skillsList = skillLines(agentConfig.systemPrefix, systemSkills);
	if (!skillsList) return "";
	return `${SKILL_PROMPT_MAP.systemSkillsPreamble}\n${skillsList}`;
}

function getWorkspaceSkillsDescriptions(skills: AgentSkill[] | undefined): string {
	const skillsList = skillLines(agentConfig.workspacePrefix, (skills ?? []).filter(isWorkspaceSkill));
	if (!skillsList) return "";
	return `${SKILL_PROMPT_MAP.workspaceSkillsPreamble}\n${skillsList}`;
}

function getCatalogSkillsDescriptions(catalogName: string | undefined, skills: AgentSkill[] | undefined): string {
	if (!catalogName || !skills) return "";
	const skillsList = skillLines(
		catalogName,
		skills.filter((skill) => !isWorkspaceSkill(skill)),
	);
	if (!skillsList) return "";
	return `${SKILL_PROMPT_MAP.catalogSkillsPreamble}\n${skillsList}`;
}

export function getAgentSkillsDescriptions(catalogName: string | undefined, skills: AgentSkill[] | undefined): string {
	const sections = [
		getSystemSkillsDescriptions(),
		getWorkspaceSkillsDescriptions(skills),
		getCatalogSkillsDescriptions(catalogName, skills),
	].filter(Boolean);

	if (!sections.length) return "";
	return `${SKILL_PROMPT_MAP.skillsPreamble}\n\n${sections.join("\n\n")}`;
}

export function getForcedSkillDescription(
	catalogName: string | undefined,
	forcedSkill: string | undefined,
	skills: AgentSkill[] | undefined,
	forcedSkillWorkspaceId?: string,
): string {
	if (!forcedSkill || (!catalogName && !forcedSkillWorkspaceId)) return "";
	const fromWorkspace = !!forcedSkillWorkspaceId;
	const offered = (skills ?? []).filter((item) => isWorkspaceSkill(item) === fromWorkspace);
	const named = offered.filter((item) => item.name === forcedSkill);
	const skill =
		named.find((item) => item.id === forcedSkillWorkspaceId) ??
		(fromWorkspace ? offered.find((item) => item.id === forcedSkillWorkspaceId) : undefined) ??
		named[0];
	if (!skill) {
		logWarn("agent-forced-skill-unknown", undefined, { catalogName, forcedSkill });
		return "";
	}

	return `${SKILL_PROMPT_MAP.forcedSkillPreamble}\n- ${skill.itemPath}: ${skill.description}\n\n${skill.content}`;
}

const zonedDate = (ts: number, timeZone?: string) => {
	const parts = new Intl.DateTimeFormat("en-US", {
		timeZone,
		calendar: "gregory",
		numberingSystem: "latn",
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
		timeZoneName: "longOffset",
	}).formatToParts(new Date(ts));
	const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((item) => item.type === type)?.value;
	return {
		day: `${part("year")}-${part("month")}-${part("day")}`,
		utcOffset: part("timeZoneName")?.replace("GMT", "UTC"),
	};
};

export function formatMessageDate(ts: number, timeZone?: string): string {
	const { day, utcOffset } = zonedDate(ts, timeZone);
	return `${AGENT_PROMPT_MAP.currentDateLabel} ${day}, ${AGENT_PROMPT_MAP.timezoneLabel} ${utcOffset}.`;
}

function getDateDescription(ts: number, previousUserTs: number | undefined): string {
	if (previousUserTs !== undefined && zonedDate(previousUserTs).day === zonedDate(ts).day) return "";
	return formatMessageDate(ts);
}

export async function getUserMessage(
	app: Application,
	ctx: Context,
	event: Extract<AgentEvent, { type: "user_message" }>,
	skills?: AgentSkill[],
	previousUserTs?: number,
): Promise<string> {
	const dateDescription = getDateDescription(event.ts, previousUserTs);
	const currentContextDescription = event.contextDescription ?? (await getCurrentContextDescription(app, ctx, event));
	const forcedSkillDescription = getForcedSkillDescription(
		event.openCatalogName,
		event.useSkill,
		skills,
		event.useSkillWorkspaceId,
	);
	const attachmentsDescription = getAttachmentsDescription(event.attachments ?? []);
	return [
		dateDescription,
		event.catalogSwitchDescription,
		currentContextDescription,
		forcedSkillDescription,
		attachmentsDescription,
		event.content,
	]
		.filter(Boolean)
		.join("\n\n");
}
