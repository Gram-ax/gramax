import type { Article } from "@core/FileStructue/Article/Article";
import { awaitPendingArticleWrite } from "@core/FileStructue/Article/pendingArticleWrite";
import type { Category } from "@core/FileStructue/Category/Category";
import { agentConfig } from "../../core/agentConfig";
import { getAgentMode } from "../../core/agentMode";
import AgentResourcesProvider from "../../core/agentResourcesProvider";
import { getSkill } from "../../core/agentSkills";
import { MCP_PROMPT_MAP } from "../../prompts/mcpPromptMap";
import { AgentArticleParser } from "../parser";
import { MarkdownDocumentParser, type MarkdownHeading } from "../parser/markdownParser";
import { fail, ok, type ToolExecutionContext, type ToolExecutionResult } from "../tool";
import { CatalogFragments, type FragmentUsage } from "../utils/catalogFragments";
import { CatalogItemLookup } from "../utils/catalogPaths";
import { CatalogPropertiesDocument } from "../utils/catalogProperties";
import { DocumentRevisionStore, documentRevision, firstBodyLine } from "../utils/documentRevision";
import { LineRange, type LineRangeInput } from "../utils/lines";

type ReadCatalogItemInput = LineRangeInput & {
	catalogName: string;
	itemPath: string;
	headingId?: string;
};

export async function runReadCatalogItem({
	app,
	ctx,
	commands,
	input,
	sessionId,
}: ToolExecutionContext): Promise<ToolExecutionResult> {
	const { catalogName, itemPath, headingId, fromLine, toLine } = input as ReadCatalogItemInput;
	const range: LineRangeInput = { fromLine, toLine };
	const fileHandles = app.agentManager.sessions.fileHandles(sessionId);
	const revisions = app.agentManager.sessions.documentRevisions?.(sessionId);
	try {
		LineRange.assertValid(range, headingId);

		let lookup: CatalogItemLookup;
		let fullMarkdown: string;
		let readHeadings: () => Promise<MarkdownHeading[]> | MarkdownHeading[];
		let readSection: (id: string) => Promise<string> | string;
		let usage: { usage?: FragmentUsage } = {};
		let revisionKey: string | undefined;

		const skill = await getSkill(app, ctx, commands, catalogName, itemPath, sessionId);
		if (skill) {
			lookup = new CatalogItemLookup(catalogName, itemPath, skill.name);
			fullMarkdown = skill.content;
			readHeadings = () => MarkdownDocumentParser.getHeadingHierarchy(skill.content);
			readSection = (id) => MarkdownDocumentParser.getHeadingSectionMarkdown(skill.content, id);
		} else {
			if (getAgentMode() === "readOnly" && AgentResourcesProvider.isSkillItemPath(itemPath)) {
				return fail(AgentResourcesProvider.notFoundMessage(catalogName, itemPath));
			}
			const catalog = await CatalogItemLookup.getReadableCatalog(app, ctx, catalogName);
			if (!catalog) return fail(`Catalog not found`);
			if (getAgentMode() !== "readOnly" && CatalogPropertiesDocument.is(itemPath)) {
				if (headingId || LineRange.has(range)) {
					return fail(`${itemPath} is read whole: omit headingId, fromLine and toLine`);
				}
				const content = CatalogPropertiesDocument.toAgentMarkdown(catalog.props);
				return ok({ ...CatalogPropertiesDocument.lookup(catalogName).asAgentJSON(), content });
			}
			const resolved = await CatalogItemLookup.resolveReadable(ctx, catalog, catalogName, itemPath);
			if (!resolved) return fail(AgentResourcesProvider.notFoundMessage(catalogName, itemPath));
			const { item } = resolved;
			lookup = resolved.lookup;
			revisionKey = DocumentRevisionStore.catalogItemKey(catalog.name, item.ref.path.value);

			await awaitPendingArticleWrite(catalog.name, item.ref.path.value);
			const parser = await AgentArticleParser.open(
				app,
				ctx,
				commands,
				catalog,
				item as Article | Category,
				sessionId,
			);
			fullMarkdown = await parser.getMarkdownForAgent();
			readHeadings = () => parser.getHeadingHierarchy();
			readSection = (id) => parser.getMarkdownForHeading(id);
			if (getAgentMode() !== "readOnly") {
				const fragment = await CatalogFragments.identify(
					catalog,
					item,
					await CatalogFragments.workspaceTools(app, ctx),
				);
				if (fragment) usage = { usage: await CatalogFragments.usage(app, ctx, fragment) };
			}
		}

		if (LineRange.has(range)) {
			const slice = LineRange.apply(fullMarkdown, range);
			if (slice.content.length > agentConfig.readMaxChars) {
				return ok({ message: MCP_PROMPT_MAP.readCatalogItem.rangeTooLarge, totalLines: slice.totalLines });
			}
			if (revisions && revisionKey) {
				revisions.recordRead(revisionKey, await documentRevision(fullMarkdown, fileHandles));
			}
			return ok({
				...lookup.asAgentJSON(),
				...usage,
				...slice,
				firstBodyLine: firstBodyLine(fullMarkdown),
				...fileHandles?.filesIn(slice.content),
			});
		}

		const content = headingId ? await readSection(headingId) : fullMarkdown;

		if (content.length > agentConfig.readMaxChars) {
			return ok({
				message: MCP_PROMPT_MAP.readCatalogItem.tooLarge,
				headings: await readHeadings(),
			});
		}
		if (revisions && revisionKey) {
			revisions.recordRead(revisionKey, await documentRevision(fullMarkdown, fileHandles));
		}
		return ok({
			...lookup.asAgentJSON(),
			...usage,
			content,
			totalLines: fullMarkdown.split("\n").length,
			firstBodyLine: firstBodyLine(fullMarkdown),
			...fileHandles?.filesIn(content),
		});
	} catch (e) {
		const msg = e instanceof Error ? e.message : String(e);
		return fail(`Failed to read item: ${msg}`);
	}
}
