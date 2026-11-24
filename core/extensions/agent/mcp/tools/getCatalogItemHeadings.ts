import type { Article } from "@core/FileStructue/Article/Article";
import type { Category } from "@core/FileStructue/Category/Category";
import { getAgentMode } from "../../core/agentMode";
import AgentResourcesProvider from "../../core/agentResourcesProvider";
import { getSkill } from "../../core/agentSkills";
import { MCP_PROMPT_MAP } from "../../prompts/mcpPromptMap";
import { AgentArticleParser } from "../parser";
import { MarkdownDocumentParser, type MarkdownHeading } from "../parser/markdownParser";
import { fail, normalizeDepth, ok, type ToolExecutionContext, type ToolExecutionResult } from "../tool";
import { CatalogItemLookup } from "../utils/catalogPaths";

type GetCatalogItemHeadingsInput = {
	catalogName: string;
	itemPath: string;
	depth?: number;
};

function collectHeadingLines(
	headings: MarkdownHeading[],
	maxDepth: number | undefined,
	level: number,
	acc: string[],
): void {
	for (const heading of headings) {
		const children = heading.children;
		const cut = maxDepth !== undefined && level >= maxDepth && children.length > 0;
		acc.push(`${"  ".repeat(level - 1)}"${heading.title}" [${heading.id}]${cut ? " …" : ""}`);
		if (!cut) collectHeadingLines(children, maxDepth, level + 1, acc);
	}
}

function toResult(lookup: CatalogItemLookup, headings: MarkdownHeading[], maxDepth: number | undefined) {
	const { catalogName, itemPath, title } = lookup.asAgentJSON();
	const lines: string[] = [];
	collectHeadingLines(headings, maxDepth, 1, lines);
	return ok({
		catalog: catalogName,
		item: itemPath,
		title,
		headings: lines.join("\n") || MCP_PROMPT_MAP.getCatalogItemHeadings.noHeadings,
	});
}

export async function runGetCatalogItemHeadings({
	app,
	ctx,
	commands,
	input,
}: ToolExecutionContext): Promise<ToolExecutionResult> {
	const { catalogName, itemPath, depth } = input as GetCatalogItemHeadingsInput;
	const maxDepth = normalizeDepth(depth);
	try {
		const skill = await getSkill(app, ctx, commands, catalogName, itemPath);
		if (skill) {
			const lookup = new CatalogItemLookup(catalogName, itemPath, skill.name);
			return toResult(lookup, MarkdownDocumentParser.getHeadingHierarchy(skill.content), maxDepth);
		}

		if (getAgentMode() === "readOnly" && AgentResourcesProvider.isSkillItemPath(itemPath)) {
			return fail(AgentResourcesProvider.notFoundMessage(catalogName, itemPath));
		}
		const catalog = await CatalogItemLookup.getReadableCatalog(app, ctx, catalogName);
		if (!catalog) return fail(`Catalog not found`);
		const resolved = await CatalogItemLookup.resolveReadable(ctx, catalog, catalogName, itemPath);
		if (!resolved) return fail(AgentResourcesProvider.notFoundMessage(catalogName, itemPath));
		const { item, lookup } = resolved;
		const parser = await AgentArticleParser.open(app, ctx, commands, catalog, item as Article | Category);
		return toResult(lookup, await parser.getHeadingHierarchy(), maxDepth);
	} catch (e) {
		const msg = e instanceof Error ? e.message : String(e);
		return fail(`Failed to read headings from item: ${msg}`);
	}
}
