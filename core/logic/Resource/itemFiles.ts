import type FileProvider from "@core/FileProvider/model/FileProvider";
import Path from "@core/FileProvider/Path/Path";
import filesUnder from "@core/FileProvider/utils/filesUnder";
import readIfFile from "@core/FileProvider/utils/readIfFile";
import type { Article } from "@core/FileStructue/Article/Article";
import { assertItemChangeable } from "@core/FileStructue/Catalog/CatalogBehavior";
import type ContextualCatalog from "@core/FileStructue/Catalog/ContextualCatalog";
import type { Category } from "@core/FileStructue/Category/Category";
import type { ItemRef } from "@core/FileStructue/Item/ItemRef";
import { ItemType } from "@core/FileStructue/Item/ItemType";
import type AppTrash from "@core/Resource/AppTrash";
import { findFilesReferrers } from "@core/Resource/fileReferrers";
import { collectOpenApiBundle, collectOpenApiFiles } from "@core/Resource/openApiBundle";
import placeResource from "@core/Resource/placeResource";
import { canonicalResource } from "@core/Resource/ResourceManager";
import type ResourceUpdater from "@core/Resource/ResourceUpdater";
import { trashFile } from "@core/Resource/trashResources";
import { type TrashedNames, trashedNamesOnce, writeBundle } from "@core/Resource/writeResource";
import type { Workspace } from "@ext/workspace/Workspace";

interface FileMove {
	file: Path;
	to: Article;
	referrers: Article[];
}

interface ItemFilesPlan {
	trash: Path[];
	moves: FileMove[];
	unknown: Path[];
	unreadable: Article[];
	/** A spec whose `$ref` leaves its folder, with the files it reaches: moved anywhere, it would point nowhere. */
	kept: Path[];
	section: Path | null;
}

export interface MovedFile {
	name: string;
	article: string;
}

type Parse = (article: Article) => Promise<void>;

export interface ItemFilesDeps {
	catalog: ContextualCatalog;
	workspace: Workspace;
	trash: AppTrash;
	updater: ResourceUpdater;
	parse: Parse;
}

const sectionArticles = (category: Category): Article[] => [
	category,
	...category.items.flatMap((item) =>
		item.type === ItemType.category ? sectionArticles(item as Category) : [item as Article],
	),
];

const articlesOf = (item: Article | undefined): Article[] => {
	if (!item) return [];
	return item.type === ItemType.category ? sectionArticles(item as Category) : [item];
};

const resourcesOf = async (article: Article, parse: Parse): Promise<Path[]> => {
	try {
		await parse(article);
		const resourceManager = await article.parsedContent.read((p) => p?.parsedContext.getResourceManager());
		// As stored: the link may spell the name another way (`My%20File.png`, a decomposed letter).
		const stored = await Promise.all(
			(resourceManager?.resources ?? []).map((src) => resourceManager.resolveStored(src)),
		);
		return stored.filter(Boolean).map(({ absolutePath }) => absolutePath);
	} catch {
		// Broken or unreadable: what it refers to is unknown; a section's folder scan still finds its files.
		return [];
	}
};

const folderFiles = async (fp: FileProvider, folder: Path): Promise<Path[]> =>
	(await filesUnder(fp, folder)).map((item) => item.path).filter((path) => path.extension !== "md");

export const planItemFiles = async (
	{ catalog, workspace, parse }: Pick<ItemFilesDeps, "catalog" | "workspace" | "parse">,
	path: Path,
	alsoDeleted: Path[] = [],
): Promise<ItemFilesPlan | null> => {
	const item = catalog.findItemByItemPath<Article>(path);
	if (!item) return null;

	const fp = workspace.getFileProvider();
	const isSection = item.type === ItemType.category;
	const deleted = articlesOf(item);
	const section = isSection ? item.ref.path.parentDirectoryPath : null;
	// An article's own files lie in its folder; anything else serves someone else and outlives it.
	const ownFolder = section ?? item.ref.path.parentDirectoryPath;

	const files = new Map<string, Path>();
	// `![](./)` names the article's folder: never something to move or delete as a file.
	for (const article of deleted)
		for (const file of await resourcesOf(article, parse))
			if (ownFolder.subDirectory(file) && !(await fp.isFolder(file))) files.set(file.value, file);
	if (section) for (const file of await folderFiles(fp, section)) files.set(file.value, file);

	const treeOrder = new Map(catalog.deref.getContentItems().map((article, index) => [article, index]));
	const byTree = (a: Article, b: Article) =>
		(treeOrder.get(a) ?? Number.MAX_SAFE_INTEGER) - (treeOrder.get(b) ?? Number.MAX_SAFE_INTEGER);

	const plan: ItemFilesPlan = { trash: [], moves: [], unknown: [], unreadable: [], kept: [], section };
	const goneWithIt = alsoDeleted.flatMap((other) => articlesOf(catalog.findItemByItemPath<Article>(other)));
	const isDeleted = (a: Article) => deleted.includes(a) || goneWithIt.includes(a);
	const referrersOf = await findFilesReferrers(catalog, [...files.values()], isDeleted, parse);
	for (const file of files.values()) {
		const { referrers, unreadable } = referrersOf.get(file.value);
		for (const article of unreadable) if (!plan.unreadable.includes(article)) plan.unreadable.push(article);
		if (unreadable.length) plan.unknown.push(file);
		else if (!referrers.length) plan.trash.push(file);
		else plan.moves.push({ file, to: referrers.sort(byTree)[0], referrers });
	}
	await groupSpecBundles(plan, fp, [...files.values()]);
	return plan;
};

/** A spec moves with its parts, so theirs are not moves of their own; one whose `$ref` leaves its folder stays. */
const groupSpecBundles = async (plan: ItemFilesPlan, fp: FileProvider, files: Path[]) => {
	const read = (file: Path) => readIfFile(fp, file);
	const carried = new Set<string>();
	for (const { file } of plan.moves) {
		const bundle = await collectOpenApiBundle(file, read);
		if (bundle) {
			for (const part of bundle.keys())
				if (part !== file.nameWithExtension) carried.add(file.parentDirectoryPath.join(new Path(part)).value);
			continue;
		}
		const reached = await collectOpenApiFiles(file, read);
		for (const part of files) if (reached.has(part.value) && !plan.kept.includes(part)) plan.kept.push(part);
	}
	const isKept = (file: Path) => plan.kept.includes(file);
	plan.moves = plan.moves.filter((move) => !isKept(move.file) && !carried.has(move.file.value));
	plan.trash = plan.trash.filter((file) => !isKept(file));
	plan.unknown = plan.unknown.filter((file) => !isKept(file));
};

const staysPut = (file: Path, to: Article, section: Path | null) =>
	!!to.ref.path.parentDirectoryPath.subDirectory(file) && !section?.subDirectory(file);

/** The copy next to `to`, and the parts of a spec that went along with it. */
const copyNextTo = async (
	fp: FileProvider,
	workspace: Workspace,
	catalog: ContextualCatalog,
	trashedNames: TrashedNames,
	to: Article,
	file: Path,
): Promise<{ copy: Path; parts: Path[] }> => {
	const folder = to.ref.path.parentDirectoryPath;
	const bundle = await collectOpenApiBundle(file, (part) => readIfFile(fp, part));
	if (!bundle || bundle.size === 1) {
		const put = async (copy: Path) => {
			await fp.copy(file, copy);
			return true;
		};
		const resourceManager = { getAbsolutePath: (path: Path) => folder.join(path) };
		const wanted = new Path(file.nameWithExtension);
		const placement = { fp, workspace, catalog, resourceManager, wanted, baseFileName: file.name, put };
		const placed = await placeResource({ ...placement, alsoTaken: trashedNames });
		return { copy: folder.join(placed.path), parts: [] };
	}

	const bundleFolder = await writeBundle(fp, workspace, catalog, folder, file.name, bundle, trashedNames);
	const parts = [...bundle.keys()].filter((part) => part !== file.nameWithExtension);
	return {
		copy: bundleFolder.join(new Path(file.nameWithExtension)),
		parts: parts.map((part) => file.parentDirectoryPath.join(new Path(part))),
	};
};

/**
 * Copies first, then the referring articles saved pointing at them, and only then the originals go:
 * a failure on the way leaves every article with a file it can open.
 */
const applyItemFilesPlan = async (
	plan: ItemFilesPlan,
	{ catalog, workspace, trash, updater }: Omit<ItemFilesDeps, "parse">,
): Promise<MovedFile[]> => {
	const fp = workspace.getFileProvider();
	const moved: MovedFile[] = [];
	const erase = (file: Path) => trashFile(trash, fp, catalog, file, () => fp.readAsBinary(file));

	const trashedNames = trashedNamesOnce(trash, catalog);
	const movedOriginals: Path[] = [];
	for (const { file, to, referrers } of plan.moves) {
		if (staysPut(file, to, plan.section)) continue;

		const { copy, parts } = await copyNextTo(fp, workspace, catalog, trashedNames, to, file);
		await updater.moveResources(referrers, new Map([[canonicalResource(file), copy]]));
		movedOriginals.push(file, ...parts);
		moved.push({ name: copy.nameWithExtension, article: to.getTitle() });
	}
	// Only once every move went through: until then the article being deleted still shows the originals.
	for (const file of movedOriginals) await erase(file);
	for (const file of plan.trash) await erase(file);
	// Unknown: an article leaves them in place; a section's folder goes, so they go to the trash with it.
	if (plan.section) for (const file of plan.unknown) await erase(file);
	return moved;
};

export const deleteItemWithFiles = async (
	deps: ItemFilesDeps,
	path: Path,
	alsoDeleted: Path[] = [],
	silent = false,
): Promise<MovedFile[]> => {
	// Before any file is touched: `deleteItem` refusing a read-only item later would leave its files moved away.
	assertItemChangeable(deps.catalog, deps.catalog.findItemByItemPath(path));
	const plan = await planItemFiles(deps, path, alsoDeleted);
	const moved = plan ? await applyItemFilesPlan(plan, deps) : [];
	const fp = deps.workspace.getFileProvider();
	// A section's folder goes whole: what it keeps waits in the trash and comes back to the same place.
	const kept: [Path, Buffer][] = [];
	for (const file of plan?.section ? plan.kept : []) {
		const content = await fp.readAsBinary(file);
		await deps.trash.put(deps.catalog.name, deps.catalog.basePath.subDirectory(file), content);
		kept.push([file, content]);
	}
	// No resource cleanup: it would erase the files the plan kept for others.
	const deleteVersion = async (ref: ItemRef) => void (await deleteItemWithFiles(deps, ref.path, [], true));
	await deps.catalog.deleteItem(fp.getItemRef(path), silent, deleteVersion);
	for (const [file, content] of kept) await fp.write(file, content);
	return moved;
};
