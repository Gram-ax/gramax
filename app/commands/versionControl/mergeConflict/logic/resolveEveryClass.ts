import type Context from "@core/Context/Context";
import Path from "@core/FileProvider/Path/Path";
import type { Article } from "@core/FileStructue/Article/Article";
import type ContextualCatalog from "@core/FileStructue/Catalog/ContextualCatalog";
import itemAtItemPath from "@ext/articleProvider/logic/itemAtItemPath";
import readProviderArticles from "@ext/articleProvider/logic/readProviderArticles";
import { isDeletionOpen, isFileConflict, isPlacementOpen } from "@ext/git/core/GitConflict/logic/isOpenConflict";
import { openDisputes } from "@ext/git/core/GitConflict/logic/mergeProperties";

export type Side = "mine" | "incoming";

export type ConflictSiblings = {
	versionControl: {
		mergeConflict: {
			resolveArticleDispute: { do: (args: Record<string, unknown>) => Promise<unknown> };
			resolveFileConflict: { do: (args: Record<string, unknown>) => Promise<unknown> };
		};
	};
};

/** The event rewrites bodies; a frontmatter dispute is only in the manifest, and answering one is bookkeeping. */
const resolveProperties = async (commands: ConflictSiblings, ctx: Context, catalog: ContextualCatalog, side: Side) => {
	const manifest = catalog.repo.conflictManifest;
	if (!manifest) return;

	await readProviderArticles(catalog);

	const records = Object.values((await manifest.read()).files).filter(
		(record) => openDisputes(record.properties).length,
	);
	for (const record of records) {
		const article = await itemAtItemPath<Article>(catalog, catalog.getItemRefPath(new Path(record.path)));
		if (!article) continue;
		for (const dispute of openDisputes(record.properties)) {
			await commands.versionControl.mergeConflict.resolveArticleDispute.do({
				articlePath: article.ref.path,
				catalogName: catalog.name,
				ctx,
				dispute: { key: dispute.key, kind: "property" },
				side,
			});
		}
	}
};

/** Nothing in the file marks it: the frozen sides are the only record that the decision is still open. */
const resolveDeletions = async (commands: ConflictSiblings, ctx: Context, catalog: ContextualCatalog, side: Side) => {
	const manifest = catalog.repo.conflictManifest;
	if (!manifest) return;

	await readProviderArticles(catalog);

	const records = Object.values((await manifest.read()).files).filter(
		(record) => !isFileConflict(record) && isDeletionOpen(record),
	);
	for (const record of records) {
		const article = await itemAtItemPath<Article>(catalog, catalog.getItemRefPath(new Path(record.path)));
		if (!article) continue;
		await commands.versionControl.mergeConflict.resolveArticleDispute.do({
			articlePath: article.ref.path,
			catalogName: catalog.name,
			ctx,
			dispute: { kind: "deletion" },
			side,
		});
	}
};

/** One answer per moved article or folder: the command takes the rest of its group with it. */
const resolvePlacements = async (commands: ConflictSiblings, ctx: Context, catalog: ContextualCatalog, side: Side) => {
	const manifest = catalog.repo.conflictManifest;
	if (!manifest) return;

	const groups = new Map<string, string>();
	for (const record of Object.values((await manifest.read()).files)) {
		if (isPlacementOpen(record) && !groups.has(record.placement.group))
			groups.set(record.placement.group, record.path);
	}
	for (const path of groups.values()) {
		const article = await itemAtItemPath<Article>(catalog, catalog.getItemRefPath(new Path(path)));
		if (!article) continue;
		await commands.versionControl.mergeConflict.resolveArticleDispute.do({
			articlePath: article.ref.path,
			catalogName: catalog.name,
			ctx,
			dispute: { kind: "placement" },
			side,
		});
	}
};

/** A file that is not an article has nowhere to hold a marker: its conflict lives in the repository state. */
const resolveFiles = async (commands: ConflictSiblings, ctx: Context, catalog: ContextualCatalog, side: Side) => {
	const state = (await catalog.repo.getState()).inner;
	if (state.value !== "mergeConflict" && state.value !== "stashConflict") return;

	// Copied: each answer rewrites the state this list comes from.
	for (const file of [...state.data.conflictFiles]) {
		await commands.versionControl.mergeConflict.resolveFileConflict.do({
			catalogName: catalog.name,
			ctx,
			path: file.path,
			side,
		});
	}
};

/**
 * Everything a conflict can be about except the body: the properties, the deletions and the files
 * that are not articles. The body is rewritten by the repository event; these three live only in the
 * manifest or in the repository state, and nothing in the document says they are still open.
 */
const resolveEveryClass = async (
	commands: ConflictSiblings,
	ctx: Context,
	catalog: ContextualCatalog,
	side: Side,
): Promise<void> => {
	await resolveProperties(commands, ctx, catalog, side);
	await resolveDeletions(commands, ctx, catalog, side);
	await resolvePlacements(commands, ctx, catalog, side);
	await resolveFiles(commands, ctx, catalog, side);
};

export default resolveEveryClass;
