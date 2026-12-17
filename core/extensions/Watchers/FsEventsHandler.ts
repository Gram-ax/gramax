import { CATEGORY_ROOT_FILENAME } from "@app/config/const";
import type Context from "@core/Context/Context";
import Path from "@core/FileProvider/Path/Path";
import type { Article } from "@core/FileStructue/Article/Article";
import type { Catalog } from "@core/FileStructue/Catalog/Catalog";
import type { Item } from "@core/FileStructue/Item/Item";
import type { ClientItemRef } from "@core/SitePresenter/SitePresenter";
import type SitePresenterFactory from "@core/SitePresenter/SitePresenterFactory";
import { addEvent, Level, span, traced } from "@ext/loggers/opentelemetry";
import type { ItemLink } from "@ext/navigation/NavigationLinks";
import type { FsEventDto } from "@ext/Watchers/FsEvent";
import { shouldSkipFsEventsForRepositoryState } from "@ext/Watchers/fsEventPause";
import { PendingSelfWrites } from "@ext/Watchers/PendingSelfWrites";
import type { Workspace } from "@ext/workspace/Workspace";
import { classifyFsEvent } from "./classifyFsEvent";
import {
	type CatalogEventsSummary,
	catalogSummaryAttributes,
	countClassification,
	createCatalogEventsSummary,
	type GroupingSummary,
	groupingAttributes,
	MAX_LISTED,
} from "./fsEventsSummary";

export type FsHandleResult = {
	changedArticles: string[];
	navChanged: boolean;
	itemLinks: ItemLink[] | null;
	currentArticleRedirectTo: string | null;
	modifiedArticleProps?: { ref: ClientItemRef; props: Partial<ItemLink> }[];
	// A catalog other than the open one changed. The open view has nothing to re-render, but client-side
	// caches may hold that catalog's data.
	otherCatalogsChanged?: boolean;
};

export const EMPTY_FS_HANDLE_RESULT: FsHandleResult = {
	changedArticles: [],
	navChanged: false,
	itemLinks: null,
	currentArticleRedirectTo: null,
};

export const handleFsEvents = async (params: {
	events: FsEventDto[];
	catalogName: string;
	currentPath?: string;
	redirectOnly?: boolean;
	workspace: Workspace | undefined;
	sitePresenterFactory: SitePresenterFactory;
	ctx: Context;
}): Promise<FsHandleResult> => {
	const { events, catalogName, workspace, currentPath, redirectOnly } = params;
	if (!events.length && !redirectOnly) return EMPTY_FS_HANDLE_RESULT;
	if (!workspace) {
		addEvent("dropped", Level.Important, { reason: "no-workspace", events: events.length });
		return EMPTY_FS_HANDLE_RESULT;
	}

	const openCatalog = catalogName ? await workspace.getContextlessCatalog(catalogName) : undefined;
	if (redirectOnly) {
		if (
			!openCatalog ||
			!currentPath ||
			shouldSkipFsEventsForRepositoryState((await openCatalog.repo.peekState()).value)
		)
			return EMPTY_FS_HANDLE_RESULT;
		const rename = events.find((event) => event.kind.type === "renamed" && event.kind.from === currentPath);
		return {
			...EMPTY_FS_HANDLE_RESULT,
			currentArticleRedirectTo: await findRedirectTarget(
				openCatalog,
				workspace,
				currentPath,
				rename?.relPath ?? null,
				events,
			),
		};
	}

	const uniqueEvents = dedupeEvents(events);
	const { byCatalog, summary: grouping } = groupByCatalog(workspace, uniqueEvents);
	addEvent("grouping", Level.Important, groupingAttributes({ ...grouping, received: events.length }));

	const { result, summary } = await applyToOpenCatalog({ ...params, catalog: openCatalog, events: uniqueEvents });
	addEvent("open-catalog", Level.Important, {
		catalogName,
		resolved: !!openCatalog,
		...(summary && catalogSummaryAttributes(summary)),
	});

	// The UI only renders the open catalog, but every loaded catalog caches its item tree in memory. An event
	// for a catalog that is not open (home page, another catalog) must still reach it, or it keeps serving
	// the stale tree until the workspace is reloaded. The open catalog goes first: the user is looking at it.
	const otherCatalogsChanged = await syncBackgroundCatalogs(workspace, openCatalog, byCatalog);
	await notifyCatalogSubscribers(workspace, byCatalog);

	return otherCatalogsChanged ? { ...result, otherCatalogsChanged } : result;
};

/**
 * Web: the writes of every tab arrive over BroadcastChannel. The backend cannot tell which catalog this tab
 * shows, and swapping that tree under the editor loses the typing, so no catalog tree is touched here.
 */
export const handleBroadcastFsEvents = async (workspace: Workspace, events: FsEventDto[]): Promise<void> => {
	await notifyCatalogSubscribers(workspace, groupByCatalog(workspace, dedupeEvents(events)).byCatalog);
};

const applyToOpenCatalog = async (params: {
	catalog: Catalog | undefined;
	events: FsEventDto[];
	currentPath?: string;
	workspace: Workspace;
	sitePresenterFactory: SitePresenterFactory;
	ctx: Context;
}): Promise<{ result: FsHandleResult; summary: CatalogEventsSummary | null }> => {
	const { catalog, events, currentPath, workspace, sitePresenterFactory, ctx } = params;
	if (!catalog) return { result: EMPTY_FS_HANDLE_RESULT, summary: null };

	const isCurrentArticleResource = async (workspaceRel: string): Promise<boolean> => {
		if (!currentPath) return false;
		const item = catalog.findItemByItemPath<Article>(new Path(currentPath));
		if (!item) return false;
		const target = new Path(workspaceRel).removeExtraSymbols;
		const isParsedResource = await item.parsedContent.read((parsed) => {
			if (!parsed) return null;
			const rm = parsed.parsedContext.getResourceManager();
			return rm.getAllPaths().some((res) => rm.getAbsolutePath(res).removeExtraSymbols.value === target.value);
		});
		if (isParsedResource !== null) return isParsedResource;
		// The previous reload dropped the parse and the client re-parses without holding back the next batch
		// The article may be gone or mid-write in this same batch: one unreadable file must not fail the whole batch
		const content = await item.getContent().catch((): string => null);
		if (content === null) return false;
		return content.includes(target.nameWithExtension) || content.includes(encodeURI(target.nameWithExtension));
	};

	const { applied, summary } = await applyCatalogEvents(catalog, events, {
		workspace,
		currentPath,
		isCurrentArticleResource,
	});
	if (!applied) return { result: EMPTY_FS_HANDLE_RESULT, summary };
	const { changedArticles, navChanged, renamedCurrentTo } = applied;

	const sp = sitePresenterFactory.fromContext(ctx);
	const itemLinks = navChanged ? await sp.getCatalogNav(catalog, currentPath ?? "") : null;
	const modifiedArticleProps = navChanged ? undefined : buildModifiedArticleProps(catalog, changedArticles);
	const currentArticleRedirectTo = currentPath
		? await findRedirectTarget(catalog, workspace, currentPath, renamedCurrentTo, events)
		: null;

	return {
		result: {
			changedArticles: [...changedArticles],
			navChanged,
			itemLinks,
			currentArticleRedirectTo,
			modifiedArticleProps,
		},
		summary,
	};
};

type ApplyDeps = {
	workspace: Workspace;
	currentPath?: string;
	isCurrentArticleResource?: (workspaceRel: string) => Promise<boolean>;
};

type AppliedEvents = { changedArticles: Set<string>; navChanged: boolean; renamedCurrentTo: string | null };

// Applies the events to one catalog's in-memory state. `applied` is null when the repository is
// mid-operation (merge, rebase…) and the catalog must not be touched.
const applyCatalogEvents = async (
	catalog: Catalog,
	events: FsEventDto[],
	deps: ApplyDeps,
): Promise<{ applied: AppliedEvents | null; summary: CatalogEventsSummary }> => {
	const { workspace, currentPath, isCurrentArticleResource } = deps;
	const summary = createCatalogEventsSummary(catalog.basePath.value);

	const state = (await catalog.repo.peekState()).value;
	if (shouldSkipFsEventsForRepositoryState(state)) {
		summary.skipped = state ?? null;
		return { applied: null, summary };
	}

	const fp = workspace.getFileProvider();
	const isSelfWrite = (workspaceRel: string) =>
		PendingSelfWrites.covers(fp.rootPath.join(new Path(workspaceRel)).value);

	const changedArticles = new Set<string>();
	let navChanged = false;
	let renamedCurrentTo: string | null = null;

	for (const event of events) {
		// The watcher lost events and cannot say which. Nothing about this one is path-scoped, so it
		// skips classification entirely: reload the catalog and re-read the open article.
		if (event.kind.type === "rescan") {
			countClassification(summary, event.relPath, { type: "rescan" });
			navChanged = true;
			if (currentPath) changedArticles.add(currentPath);
			continue;
		}

		const classified = await classifyFsEvent(event, {
			catalog,
			fp,
			isSelfWrite,
			currentArticlePath: currentPath,
			isCurrentArticleResource,
		});
		countClassification(summary, event.relPath, classified);
		if (classified.type === "structural") {
			navChanged = true;
			if (currentPath && event.kind.type === "renamed" && event.kind.from === currentPath)
				renamedCurrentTo = event.relPath;
		} else if (classified.type === "patch") {
			const { navPropsChanged } = await catalog.patchModified(classified.catalogRel);
			if (navPropsChanged) navChanged = true;
			changedArticles.add(classified.articleRelPath);
		} else if (classified.type === "resource") {
			// Not dropped: requests for its other files are reading this parse right now.
			catalog.findItemByItemPath<Article>(new Path(classified.articleRelPath))?.markParseStale();
			changedArticles.add(classified.articleRelPath);
		}
	}

	if (navChanged) {
		await catalog.update({ filesChanged: true });
		summary.updated = true;
	}

	summary.navChanged = navChanged;
	summary.changedArticles = changedArticles.size;
	return { applied: { changedArticles, navChanged, renamedCurrentTo }, summary };
};

// Returns whether any background catalog changed.
const syncBackgroundCatalogs = async (
	workspace: Workspace,
	openCatalog: Catalog | undefined,
	byCatalog: EventsByCatalog,
): Promise<boolean> => {
	let changed = false;
	const log = { names: [] as string[], changed: [] as boolean[], skipped: [] as string[], notLoaded: 0, errors: 0 };

	for (const [name, own] of byCatalog) {
		// Without `load` this yields only an already loaded catalog. One that was never opened has no
		// cached tree to go stale and reads the disk when it is first opened.
		const catalog = workspace.getAllCatalogs().get(name)?.upgrade("catalog");
		// Compared by object, not by name: an open version of a catalog is read from a git ref and ignores
		// disk events, so the workdir catalog behind it still has to be synced here.
		if (!catalog) {
			log.notLoaded += 1;
			continue;
		}
		if (catalog === openCatalog) continue;

		try {
			const { applied, summary } = await applyCatalogEvents(catalog, own, { workspace });
			const catalogChanged = !!applied && (applied.navChanged || applied.changedArticles.size > 0);
			if (catalogChanged) changed = true;
			if (log.names.length < MAX_LISTED) {
				log.names.push(name);
				log.changed.push(catalogChanged);
				log.skipped.push(summary.skipped ?? "");
			}
		} catch (e) {
			log.errors += 1;
			// A catalog nobody is looking at must not fail the batch for the one that is open.
			span()?.recordException(e);
		}
	}

	if (log.names.length || log.notLoaded || log.errors) addEvent("background", Level.Important, log);
	return changed;
};

// Self-writes count here: the tree already has them, but the cached status and the subscribers do not.
// An entry that was never loaded has no tree, yet its repository caches a status too. Subscribers are not
// awaited: the UI waits for this batch.
const notifyCatalogSubscribers = async (workspace: Workspace, byCatalog: EventsByCatalog): Promise<void> => {
	for (const [name, events] of byCatalog) {
		const catalog = workspace.getAllCatalogs().get(name);
		if (!catalog) continue;

		try {
			if (shouldSkipFsEventsForRepositoryState((await catalog.repo.peekState()).value)) continue;
		} catch (e) {
			// A catalog whose state cannot be read must not cost the others, nor the open one, its update.
			span()?.recordException(e);
			continue;
		}

		catalog.repo.resetCachedStatus();
		void traced("catalog-fs-changed", { level: Level.Internal }, () =>
			workspace.events.emit("catalog-fs-changed", { catalogName: name, events }),
		).catch(() => {});
	}
};

type EventsByCatalog = Map<string, FsEventDto[]>;

const groupByCatalog = (
	workspace: Workspace,
	events: FsEventDto[],
): { byCatalog: EventsByCatalog; summary: Omit<GroupingSummary, "received"> } => {
	const catalogs = workspace.getAllCatalogs();
	const nameByBasePath = new Map<string, string>();
	for (const [name, catalog] of catalogs) nameByBasePath.set(catalog.basePath.removeExtraSymbols.value, name);

	const byCatalog = new Map<string, Set<FsEventDto>>();
	const add = (name: string, event: FsEventDto) => {
		const own = byCatalog.get(name) ?? new Set<FsEventDto>();
		own.add(event);
		byCatalog.set(name, own);
	};

	const unowned: string[] = [];
	let gitInternal = 0;

	for (const event of events) {
		if (event.kind.type === "rescan") {
			for (const name of catalogs.keys()) add(name, event);
			continue;
		}
		const paths = event.kind.type === "renamed" ? [event.relPath, event.kind.from] : [event.relPath];
		let owned = false;
		let ownerless = false;
		for (const raw of paths) {
			const owner = findOwner(nameByBasePath, new Path(raw).removeExtraSymbols.value);
			if (!owner) ownerless = true;
			// The repository's own files are not the catalog's; another tab writes `.git/gramax/state.json` mid-sync.
			else if (!isGitInternal(owner.relativePath)) {
				add(owner.name, event);
				owned = true;
			}
		}
		if (owned) continue;
		if (ownerless) unowned.push(event.relPath);
		else gitInternal += 1;
	}

	return {
		byCatalog: new Map([...byCatalog].map(([name, own]) => [name, [...own]])),
		summary: { unique: events.length, catalogs: byCatalog.size, gitInternal, unowned },
	};
};

// The deepest base path over the path wins, so a nested catalog's files are not its parent's, and `a` never
// owns `ab/x.md`.
const findOwner = (
	nameByBasePath: Map<string, string>,
	path: string,
): { name: string; relativePath: string } | undefined => {
	for (let current = path; ; current = current.slice(0, Math.max(current.lastIndexOf("/"), 0))) {
		const name = nameByBasePath.get(current);
		if (name !== undefined) return { name, relativePath: current ? path.slice(current.length + 1) : path };
		if (!current) return undefined;
	}
};

const isGitInternal = (relativePath: string): boolean => relativePath === ".git" || relativePath.startsWith(".git/");

const dedupeEvents = (events: FsEventDto[]): FsEventDto[] => {
	const seen = new Set<string>();
	return events.filter((e) => {
		const key = `${e.kind.type}:${e.relPath}:${e.kind.type === "renamed" ? e.kind.from : ""}`;
		if (seen.has(key)) return false;
		seen.add(key);
		return true;
	});
};

const buildModifiedArticleProps = (
	catalog: Catalog,
	changedArticles: Set<string>,
): { ref: ClientItemRef; props: Partial<ItemLink> }[] | undefined => {
	if (changedArticles.size === 0) return undefined;
	const out: { ref: ClientItemRef; props: Partial<ItemLink> }[] = [];
	for (const articlePath of changedArticles) {
		const item = catalog.findItemByItemPath(new Path(articlePath));
		if (item)
			out.push({
				ref: { path: item.ref.path.value, storageId: item.ref.storageId },
				props: { title: item.props.title?.toString() || "" },
			});
	}
	return out;
};

const findRedirectTarget = async (
	catalog: Catalog,
	workspace: Workspace,
	currentPath: string,
	renamedTo: string | null,
	events: FsEventDto[],
): Promise<string | null> => {
	// An article read from a revision (`<catalog>:<scope>/…`) has no file of its own to lose.
	if (currentPath.split("/", 1)[0].includes(":")) return null;
	const fp = workspace.getFileProvider();
	const current = new Path(currentPath);
	if (await fp.exists(current)) return null;

	// "+" on an article turns it into a category (`a.md` → `a/_index.md`) and puts the new article inside: the
	// item and its URL stay, and the client is already on its way to the new child. A redirect here would pull
	// it back (#1009). A category made without a child has nowhere to go to, so the page is shown as before.
	// Relies on the rename and the child creation arriving in one batch: "+" makes both in one operation, well
	// within the FsEventsBatcher debounce. Were they split, the first batch would still redirect to the category.
	const categoryFolder = current.stripExtension;
	const categoryRoot = new Path(categoryFolder).join(new Path(CATEGORY_ROOT_FILENAME));
	const gotChild = events.some(
		(e) =>
			e.kind.type === "created" && e.relPath.startsWith(`${categoryFolder}/`) && e.relPath !== categoryRoot.value,
	);
	if (gotChild && (await fp.exists(categoryRoot))) return null;

	if (renamedTo) {
		const renamed = catalog.findItemByItemPath(new Path(renamedTo));
		if (renamed) return (await catalog.getPathname(renamed)) ?? null;
	}

	const moved = findMovedArticle(catalog, new Path(currentPath));
	if (moved) return (await catalog.getPathname(moved)) ?? null;

	let target: Item | undefined;
	let folder = new Path(currentPath).parentDirectoryPath;
	while (folder.value) {
		const parent = catalog.findItemByItemPath(folder.join(new Path(CATEGORY_ROOT_FILENAME)));
		if (parent) {
			target = parent;
			break;
		}
		folder = folder.parentDirectoryPath;
	}
	if (!target) target = catalog.getRootCategory().items[0];
	if (!target) return null;

	return (await catalog.getPathname(target)) ?? null;
};

const findMovedArticle = (catalog: Catalog, currentPath: Path): Item | undefined => {
	const root = catalog.getRootCategory();
	const relative = root.folderPath.subDirectory(currentPath);
	if (!relative) return undefined;

	const logicTail =
		relative.nameWithExtension === CATEGORY_ROOT_FILENAME
			? relative.parentDirectoryPath.value
			: relative.stripExtension;
	const logicPath = Path.join(root.logicPath, logicTail);
	return catalog.findArticle(logicPath, []) ?? catalog.aliases.findArticle(logicPath) ?? undefined;
};
