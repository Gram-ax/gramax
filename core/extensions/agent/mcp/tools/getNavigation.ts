import type Context from "@core/Context/Context";
import type { Catalog } from "@core/FileStructue/Catalog/Catalog";
import type ContextualCatalog from "@core/FileStructue/Catalog/ContextualCatalog";
import type { Category } from "@core/FileStructue/Category/Category";
import type { Item } from "@core/FileStructue/Item/Item";
import { ItemType } from "@core/FileStructue/Item/ItemType";
import { agentConfig } from "../../core/agentConfig";
import { getAgentMode } from "../../core/agentMode";
import { MCP_PROMPT_MAP } from "../../prompts/mcpPromptMap";
import { fail, normalizeDepth, ok, type ToolExecutionContext, type ToolExecutionResult } from "../tool";
import { CatalogItemLookup } from "../utils/catalogPaths";

type GetNavigationInput = {
	catalogName: string;
	itemPath?: string;
	depth?: number;
};

function collectLines(
	ctx: Context,
	catalog: Catalog | ContextualCatalog,
	items: Item[],
	maxDepth: number,
	level: number,
	acc: string[],
): void {
	const { article, category } = MCP_PROMPT_MAP.getNavigation.itemKinds;
	for (const item of items) {
		const isCategory = item.type === ItemType.category;
		const children = isCategory
			? ((item as Category).items ?? []).filter((child) => CatalogItemLookup.canRead(ctx, catalog, child))
			: [];
		const cut = level >= maxDepth && children.length > 0;
		const { itemPath, title } = CatalogItemLookup.fromCatalogItem(catalog, item).asAgentJSON();
		const kind = isCategory ? category : article;
		const showPath = itemPath && children.length > 0;
		const path = showPath ? ` [${itemPath}]` : "";
		const hidden = cut ? ` … (+${children.length})` : "";
		acc.push(`${"  ".repeat(level)}${kind} "${title}"${path}${hidden}`);
		if (!cut) collectLines(ctx, catalog, children, maxDepth, level + 1, acc);
	}
}

function propertiesDocumentLine(): string {
	const { article } = MCP_PROMPT_MAP.getNavigation.itemKinds;
	return `  ${article} "${MCP_PROMPT_MAP.catalogProperties.title}" [${agentConfig.propertiesItemPath}]`;
}

export function renderNavigationTree(
	ctx: Context,
	catalog: Catalog | ContextualCatalog,
	startNode: Item,
	maxDepth: number,
): string {
	const lines: string[] = [];
	collectLines(ctx, catalog, [startNode], maxDepth, 0, lines);
	if (startNode === catalog.getRootCategory() && getAgentMode() !== "readOnly") {
		lines.splice(1, 0, propertiesDocumentLine());
	}
	return lines.join("\n");
}

export async function runGetNavigation({ app, ctx, input }: ToolExecutionContext): Promise<ToolExecutionResult> {
	const { catalogName, itemPath, depth } = input as GetNavigationInput;
	const startPathRaw = itemPath?.trim() ?? "";
	try {
		const catalog = await CatalogItemLookup.getReadableCatalog(app, ctx, catalogName);
		if (!catalog) return fail(`Catalog not found`);
		let startNode: Item;
		if (!startPathRaw) {
			startNode = catalog.getRootCategory();
		} else {
			const item = CatalogItemLookup.findItem(catalog, startPathRaw);
			if (!item || !CatalogItemLookup.canRead(ctx, catalog, item))
				return fail(`Start item not found: ${startPathRaw}`);
			startNode = item;
		}
		const root = CatalogItemLookup.fromCatalogItem(catalog, startNode).asAgentJSON();
		const maxDepth = normalizeDepth(depth) ?? agentConfig.navigationDepthDefault;
		return ok({
			catalog: root.catalogName,
			root: root.itemPath,
			navigationTree: renderNavigationTree(ctx, catalog, startNode, maxDepth),
		});
	} catch (e) {
		const msg = e instanceof Error ? e.message : String(e);
		return fail(`Failed to build navigation: ${msg}`);
	}
}
