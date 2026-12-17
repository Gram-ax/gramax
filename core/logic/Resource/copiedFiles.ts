import type Application from "@app/types/Application";
import type Context from "@core/Context/Context";
import Path from "@core/FileProvider/Path/Path";
import readIfFile from "@core/FileProvider/utils/readIfFile";
import type { Article } from "@core/FileStructue/Article/Article";
import parseContent from "@core/FileStructue/Article/parseContent";
import type ContextualCatalog from "@core/FileStructue/Catalog/ContextualCatalog";
import { isLikelyLfsPointer } from "@core/GitLfs/logic/isLikelyLfsPointer";
import fileHash from "@core/Resource/fileHash";
import findMovedFile, { type CatalogListing, listCatalogOnce, type RememberedFile } from "@core/Resource/findMovedFile";
import { collectOpenApiBundle } from "@core/Resource/openApiBundle";
import {
	type TargetArticle,
	type TrashedNames,
	trashedNamesOnce,
	writeBundle,
	writeToFreePath,
} from "@core/Resource/writeResource";
import ArticleProvider, { type ArticleProviderType } from "@ext/articleProvider/logic/ArticleProvider";
import ParseError from "@ext/markdown/core/Parser/Error/ParseError";

export interface CopySource {
	catalogName: string;
	articlePath: string;
	itemId?: string;
	provider?: ArticleProviderType;
}

export interface CopyMoment {
	copiedAt?: number;
	copyId?: string;
}

interface SourceArticle {
	catalog: ContextualCatalog;
	path: Path;
	article: Article | undefined;
}

const listings = new WeakMap<SourceArticle, CatalogListing>();

const findSourceArticle = async (app: Application, ctx: Context, source: CopySource): Promise<SourceArticle | null> => {
	const workspace = app.wm.current();
	const catalog = await workspace.getCatalog(source.catalogName, ctx);
	if (!catalog) return null;

	const provider = source.provider ? ArticleProvider.getProvider(catalog, source.provider) : null;
	const path = provider ? provider.getArticlePath(source.itemId) : new Path(source.articlePath);
	const article = provider
		? await provider.getArticle(source.itemId)
		: catalog.findItemByItemPath<Article>(workspace.getFileProvider().getItemRef(path).path);

	if (!article) return { catalog, path, article };
	try {
		await parseContent(article, catalog, ctx, app.parser, app.parserContextFactory);
		return { catalog, path, article };
	} catch (e) {
		// Broken markup in the source: its deleted files are still in the trash, the rest cannot be read.
		if (e instanceof ParseError) return { catalog, path, article: undefined };
		throw e;
	}
};

const copiedFilePath = ({ catalog, path }: SourceArticle, src: string): Path | null =>
	catalog.basePath.subDirectory(path.parentDirectoryPath.join(new Path(src)));

const readCopiedFile = async (
	app: Application,
	ctx: Context,
	source: SourceArticle,
	src: string,
	{ copiedAt, copyId }: CopyMoment,
): Promise<Buffer | null> => {
	const { catalog, path, article } = source;
	const inCatalog = copiedFilePath(source, src);
	if (!inCatalog) return null;

	// A clipboard from an older version does not say when it was copied: only the disk can answer.
	const deletedSince = async () =>
		copiedAt == null ? null : app.appTrash.deletedSince(catalog.name, inCatalog, copiedAt);
	// The source article may be gone while its file stays for someone else: then read it straight off disk.
	const fp = app.wm.current().getFileProvider();
	const file = path.parentDirectoryPath.join(new Path(src));
	const readDisk = async () =>
		article
			? article.parsedContent.read((p) => p?.parsedContext.getResourceManager().getContent(new Path(src), ctx))
			: readIfFile(fp, file);
	const findMoved = async () => {
		const remembered = copyId ? await app.appTrash.rememberedFile(copyId, catalog.name, inCatalog) : null;
		if (!remembered) return null;
		if (!listings.has(source)) listings.set(source, listCatalogOnce(fp, catalog.basePath));
		return findMovedFile(fp, listings.get(source), remembered);
	};

	const deleted = await deletedSince();
	const disk = deleted ? null : await readDisk();
	// A cut, or another tab, deletes while the paste reads: a deletion recorded by now wins over what is on
	// disk -- that may already be a newcomer under the same name.
	const recorded = deleted ?? (await deletedSince());
	const content = recorded ? recorded.content : (disk ?? (await findMoved()));
	// An empty file is still a file; only one that is not there, or an LFS object never pulled, is lost.
	if (!content || isLikelyLfsPointer(content)) return null;
	return content;
};

const copyOpenApiBundle = async (
	app: Application,
	ctx: Context,
	source: SourceArticle,
	target: TargetArticle,
	root: string,
	moment: CopyMoment,
	bundled: Record<string, string[]>,
	trashedNames: TrashedNames,
): Promise<string | null> => {
	const rootPath = new Path(root);
	const read = (file: Path) => readCopiedFile(app, ctx, source, source.path.getRelativePath(file).value, moment);
	const bundle = await collectOpenApiBundle(source.path.parentDirectoryPath.join(rootPath), read);
	if (!bundle) return null;

	const { fp, workspace, catalog, article } = target;
	const dir = article.ref.path.parentDirectoryPath;
	const folder = await writeBundle(fp, workspace, catalog, dir, rootPath.name, bundle, trashedNames);
	const relative = (part: string) => `./${folder.nameWithExtension}/${part}`;
	const copiedRoot = relative(rootPath.nameWithExtension);
	bundled[copiedRoot] = [...bundle.keys()].filter((part) => part !== rootPath.nameWithExtension).map(relative);
	return copiedRoot;
};

export const rememberCopiedFiles = async (
	app: Application,
	ctx: Context,
	{ copyId, source, paths, openApi }: { copyId: string; source: CopySource; paths: string[]; openApi: string[] },
): Promise<void> => {
	const sourceArticle = await findSourceArticle(app, ctx, source);
	if (!sourceArticle) return;

	// Hashed as soon as read: a copy holds one file's bytes at a time, however many it names.
	const files = new Map<string, RememberedFile>();
	// Raw bytes off disk: no LFS pull and no wait on the source article; findMovedFile compares raw bytes too.
	const fp = app.wm.current().getFileProvider();
	const readNow = async (src: string) => {
		if (!copiedFilePath(sourceArticle, src)) return null;
		const file = sourceArticle.path.parentDirectoryPath.join(new Path(src));
		return readIfFile(fp, file);
	};
	const keep = async (src: string, content: Buffer | null) => {
		const path = copiedFilePath(sourceArticle, src);
		if (path && content && !files.has(path.value))
			files.set(path.value, { path: path.value, size: content.length, hash: await fileHash(content) });
	};

	for (const src of paths) {
		if (!openApi.includes(src)) {
			await keep(src, await readNow(src).catch((): null => null));
			continue;
		}
		const root = sourceArticle.path.parentDirectoryPath.join(new Path(src));
		const relative = (file: Path) => sourceArticle.path.getRelativePath(file).value;
		const bundle = await collectOpenApiBundle(root, (file) => readNow(relative(file))).catch((): null => null);
		for (const [part, content] of bundle ?? [])
			await keep(relative(root.parentDirectoryPath.join(new Path(part))), content);
	}

	await app.appTrash.rememberCopy(copyId, sourceArticle.catalog.name, [...files.values()]);
};

export interface CopiedFilesResult {
	paths: (string | null)[];
	bundled: Record<string, string[]>;
}

export const copyFilesTo = async (
	app: Application,
	ctx: Context,
	target: TargetArticle | null,
	{ source, moment, paths, openApi }: { source: CopySource; moment: CopyMoment; paths: string[]; openApi: string[] },
): Promise<CopiedFilesResult> => {
	const sourceArticle = await findSourceArticle(app, ctx, source);
	if (!sourceArticle || !target) return { paths: paths.map(() => null), bundled: {} };

	const bundled: Record<string, string[]> = {};
	const trashedNames = trashedNamesOnce(app.appTrash, target.catalog);
	const copyOne = async (src: string): Promise<string | null> => {
		if (openApi.includes(src))
			return copyOpenApiBundle(app, ctx, sourceArticle, target, src, moment, bundled, trashedNames);
		const content = await readCopiedFile(app, ctx, sourceArticle, src, moment);
		const name = new Path(`./${new Path(src).nameWithExtension}`);
		return content ? ((await writeToFreePath(app, ctx, target, name, content, trashedNames))?.value ?? null) : null;
	};

	const copied: (string | null)[] = [];
	for (const src of paths) {
		// One file too big or unreadable is one file not copied, never the whole paste.
		copied.push(await copyOne(src).catch((): null => null));
	}
	return { paths: copied, bundled };
};
