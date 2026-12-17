import { CATEGORY_ROOT_FILENAME, DOC_ROOT_FILENAME, DOC_ROOT_FILENAMES } from "@app/config/const";
import { getExecutingEnvironment } from "@app/resolveModule/env";
import { createEventEmitter, type Event, type EventArgs } from "@core/Event/EventEmitter";
import type MountFileProvider from "@core/FileProvider/MountFileProvider/MountFileProvider";
import type FileInfo from "@core/FileProvider/model/FileInfo";
import type FileProvider from "@core/FileProvider/model/FileProvider";
import Path from "@core/FileProvider/Path/Path";
import { serializeAliases } from "@core/FileStructue/Alias/serializeAliases";
import { Article, type ArticleProps } from "@core/FileStructue/Article/Article";
import { type FrontmatterFailure, frontmatterFailure } from "@core/FileStructue/Article/ArticleError";
import type FileStructureBackend from "@core/FileStructue/backend/FileStructureBackend";
import type {
	ArticleNodeDto,
	CatalogTreeDto,
	CategoryNodeDto,
	NodeDto,
	WorkspaceEntryDto,
} from "@core/FileStructue/backend/FileStructureBackend";
import findDocroot from "@core/FileStructue/backend/findDocroot";
import resolveFileStructureBackend from "@core/FileStructue/backend/resolveFileStructureBackend";
import type BaseCatalog from "@core/FileStructue/Catalog/BaseCatalog";
import { Catalog } from "@core/FileStructue/Catalog/Catalog";
import { markIdFileName, showCatalogTitle, showTopCategoryTitle } from "@core/FileStructue/Catalog/CatalogBehavior";
import CatalogEntry from "@core/FileStructue/Catalog/CatalogEntry";
import type CatalogEvents from "@core/FileStructue/Catalog/CatalogEvents";
import { type CatalogProps, ExcludedProps, normalizeCatalogProps } from "@core/FileStructue/Catalog/CatalogProps";
import CatalogPropsError from "@core/FileStructue/Catalog/CatalogPropsError";
import CatalogRegistry from "@core/FileStructue/Catalog/CatalogRegistry";
import { Category, type CategoryProps } from "@core/FileStructue/Category/Category";
import type { Item } from "@core/FileStructue/Item/Item";
import { roundedOrderAfter } from "@core/FileStructue/Item/ItemOrderUtils";
import setItemProp from "@core/FileStructue/Item/ItemPropsUtils";
import isCatalogDirName from "@core/FileStructue/isCatalogDirName";
import type PathnameData from "@core/RouterPath/model/PathnameData";
import { uniqueName } from "@core/utils/uniqueName";
import ArticleScopes from "@ext/articleProvider/logic/ArticleScopes";
import type CatalogEditProps from "@ext/catalog/actions/propsEditor/model/CatalogEditProps";
import { conflictsWithPath } from "@ext/git/core/GitConflict/logic/conflictSiblingPath";
import { readOpenConflictPaths } from "@ext/git/core/GitConflict/logic/openConflictPaths";
import { resolveLanguage } from "@ext/localization/core/model/Language";
import { addEvent, Level, trace } from "@ext/loggers/opentelemetry";
import assert from "assert";
import matter from "gray-matter";
import * as yaml from "js-yaml";

export type FSLazyLoadCatalog = (entry: CatalogEntry) => Promise<Catalog>;

export type CollisionMovement = { oldPath: Path; newPath: Path };

export type FSEvents = Event<
	"before-catalog-entry-read",
	{ path: Path; checkIsExists: boolean; initProps: CatalogProps; readError?: Error }
> &
	Event<"catalog-entry-read", { entry: CatalogEntry }> &
	Event<"catalog-pathname-resolve", { pathnameData: PathnameData; mutable: { pathname: string } }> &
	Event<"catalog-read", { fs: FileStructure; catalog: Catalog }> &
	Event<"catalog-collision-healed", { fs: FileStructure; catalog: Catalog; movements: CollisionMovement[] }> &
	Event<"item-filter", { fs: FileStructure; item: Item; parent: Category; catalogProps: CatalogProps }> &
	Event<"category-filter", { fs: FileStructure; item: Item; parent: Category; catalogProps: CatalogProps }> &
	Event<"item-save", { item: Item }> &
	Event<"catalog-save", { catalog: Catalog }> &
	Event<"item-moved", EventArgs<CatalogEvents, "item-moved">> &
	Event<"item-deleted", EventArgs<CatalogEvents, "item-deleted">> &
	Event<"item-created", EventArgs<CatalogEvents, "item-created">> &
	Event<"item-serialize", { mutable: { content: string; props: ArticleProps } }> &
	Event<"before-item-create", { catalog: Catalog; mutableItem: { item: Item } }> &
	Event<"item-order-updated", EventArgs<CatalogEvents, "item-order-updated">> &
	Event<"item-props-updated", EventArgs<CatalogEvents, "item-props-updated">> &
	Event<"item-read", { catalog: Catalog; mutable: { content: string; props: ArticleProps } }>;

// biome-ignore lint/suspicious/noExplicitAny: generic props bag for serialization
export type FSProps = { [key: string]: any };

export type MarkdownProps = {
	props: ArticleProps;
	content: string;
	/** Frontmatter that could not be read. `props` is then empty, while `content` is still the real body. */
	error?: Error;
	/** 1-based line of the file `error` points at; absent when the parser did not say where. */
	errorLine?: number;
	/** 1-based line of the file where `content` starts; unrecoverable later, since `content` is trimmed. */
	bodyStartLine?: number;
};

/** Turns the yaml parser's line inside the frontmatter block into a line of the file. */
const yamlErrorLine = (content: string, block: string, markLine: number): number => {
	const offset = content.indexOf(block);
	if (offset < 0) return undefined;
	return content.slice(0, offset).split("\n").length + markLine;
};

/** The 1-based line where the body begins. Read from the file: the parsed body is trimmed. */
export const bodyStartLine = (content: string): number => {
	// `gray-matter` reads frontmatter straight through a BOM, so the count must too.
	const lines = content.replace(/^\uFEFF/, "").split("\n");
	let index = 0;
	if (lines[0]?.trimEnd() === "---") {
		const closing = lines.findIndex((line, i) => i > 0 && line.trimEnd() === "---");
		if (closing > 0) index = closing + 1;
	}
	while (index < lines.length && !lines[index].trim()) index++;
	// The scan runs off the end of a file that is nothing but blank lines; the gutter needs a real line.
	return Math.min(index + 1, lines.length);
};

/**
 * Git flags a backend saw while scanning. A backend that cannot see the repository reports none, and
 * the absence is the signal for `FSCatalogEntryAttachGit` to probe the directory itself — so the keys
 * must stay out of the props entirely rather than be set to `undefined`.
 */
type GitCatalogProps = Pick<CatalogProps, "isGitRepo" | "isBareRepo" | "hasGitmodules">;

const gitPropsOf = (dto: WorkspaceEntryDto): GitCatalogProps => {
	if (dto.isGitRepo === undefined) return {};
	return { isGitRepo: dto.isGitRepo, isBareRepo: dto.isBareRepo, hasGitmodules: dto.hasGitmodules };
};

/** A sequence or a scalar is valid YAML and still not props — the same rule both backends apply. */
const isCatalogProps = (value: unknown): value is CatalogProps | null | undefined =>
	!value || (typeof value === "object" && !Array.isArray(value));

export default class FileStructure {
	private _events = createEventEmitter<FSEvents>();
	private _collisionMovements = new WeakMap<Catalog, CollisionMovement[]>();
	private _backend: FileStructureBackend;
	private _catalogRegistry = new CatalogRegistry();
	private _articleScopes = new ArticleScopes();

	constructor(
		private _fp: MountFileProvider,
		private _isReadOnly: boolean,
		knownWorkspacePaths: string[] = [],
		backend?: FileStructureBackend,
	) {
		this._backend = backend ?? resolveFileStructureBackend(_fp, knownWorkspacePaths, _isReadOnly);
	}

	get backend(): FileStructureBackend {
		return this._backend;
	}

	get isReadOnly(): boolean {
		return this._isReadOnly;
	}

	get catalogRegistry(): CatalogRegistry {
		return this._catalogRegistry;
	}

	/**
	 * Exact names, matching what `findDocroot` and the Rust scan accept. The loose regexp this used
	 * also matched e.g. `my-root.yaml`, so editing such a file made `Workspace` reload a catalog whose
	 * doc-root the scan could not then resolve.
	 */
	static isCatalog(path: Path): boolean {
		return (DOC_ROOT_FILENAMES as readonly string[]).includes(path.nameWithExtension);
	}

	static getCatalogPath(catalog: BaseCatalog): Path {
		return catalog.basePath;
	}

	/** Top-level directories of a workspace that may hold a catalog. */
	static async getCatalogDirs(fp: FileProvider): Promise<FileInfo[]> {
		const items = await fp.getItems(Path.empty);
		return items.filter((i) => i.isDirectory() && isCatalogDirName(i.name));
	}

	get fp() {
		return this._fp;
	}

	get events() {
		return this._events;
	}

	get articleScopes() {
		return this._articleScopes;
	}

	@trace({ level: Level.Internal, omitResult: true })
	async getCatalogEntries(): Promise<CatalogEntry[]> {
		const entries = await this._backend.scanWorkspace();
		const out = await entries.mapAsync((entry) => this._makeEntryFromWorkspace(entry));
		return out.filter(Boolean);
	}

	private async _makeEntryFromWorkspace(dto: WorkspaceEntryDto): Promise<CatalogEntry> {
		const dirPath = new Path(dto.relPath);
		const initProps = gitPropsOf(dto);

		const beforeRead: EventArgs<FSEvents, "before-catalog-entry-read"> = {
			path: dirPath,
			checkIsExists: true,
			initProps,
		};
		await this._events.emit("before-catalog-entry-read", beforeRead);
		// The workspace scan sees disk metadata before the Git mount is attached, including reader workdirs.
		if (!beforeRead.readError && this._fp.at(dirPath).kind === "git")
			return await this.getCatalogEntryByPath(dirPath, true, initProps);

		const docrootRel = beforeRead.readError ? null : dto.docrootRel;
		const docrootPath = dirPath.join(new Path(docrootRel ?? DOC_ROOT_FILENAME));
		const props: CatalogProps = docrootRel ? dto.catalogProps : this._defaultProps(dirPath);
		const entry = this._makeCatalogEntry(dirPath, docrootPath, { ...initProps, ...props }, beforeRead.readError);

		await this._events.emit("catalog-entry-read", { entry });
		return entry;
	}

	@trace({ level: Level.Internal })
	async getCatalogByPath(path: Path, checkIsExists = true): Promise<Catalog> {
		const initProps: CatalogProps = {};
		// Mount the git provider first (bare repos) so the scan below resolves `at(path)` to it and
		// reads the doc-root straight from the tree — a bare repo has no working copy on disk, only
		// `.git/`, so a pre-mount disk scan would find nothing.
		const beforeRead: EventArgs<FSEvents, "before-catalog-entry-read"> = { path, checkIsExists, initProps };
		await this._events.emit("before-catalog-entry-read", beforeRead);
		if (beforeRead.readError) throw beforeRead.readError;

		if (checkIsExists) await this._assertReadable(path);

		const tree = await this._backend.scanCatalog(path);
		const entry = this._makeEntryFromTree(path, tree, initProps);

		await this._events.emit("catalog-entry-read", { entry });
		return await this._hydrateCatalogFromTree(entry, tree);
	}

	@trace({ level: Level.Internal })
	async getCatalogEntryByPath(path: Path, checkIsExists = true, initProps: CatalogProps = {}): Promise<CatalogEntry> {
		const beforeRead: EventArgs<FSEvents, "before-catalog-entry-read"> = { path, checkIsExists, initProps };
		await this._events.emit("before-catalog-entry-read", beforeRead);

		const docroot = beforeRead.readError ? null : await findDocroot(this._fp, path);

		if (checkIsExists && !(docroot || (await this.fp.exists(path)))) return;

		const props: CatalogProps = docroot ? await this._parseYaml(docroot) : this._defaultProps(path);
		const docrootPath = docroot ?? path.join(new Path(DOC_ROOT_FILENAME));
		const entry = this._makeCatalogEntry(path, docrootPath, { ...initProps, ...props }, beforeRead.readError);

		await this._events.emit("catalog-entry-read", { entry });
		return entry;
	}

	private _makeCatalogEntry(basePath: Path, docrootPath: Path, props: CatalogProps, readError?: Error): CatalogEntry {
		const registered = this._catalogRegistry.resolve(basePath);
		return new CatalogEntry({
			name: registered?.name ?? basePath.nameWithExtension,
			rootCaterogyRef: this._fp.getItemRef(docrootPath),
			basePath,
			props: showCatalogTitle(registered?.behavior, normalizeCatalogProps({ ...props, ...registered?.props })),
			behavior: registered?.behavior,
			load: async (entry) => {
				if (readError) throw readError;
				return await this._getCatalogByEntry(entry);
			},
			isReadOnly: this._isReadOnly,
			fs: this,
		});
	}

	@trace({ level: Level.Internal })
	async createCatalog(props: CatalogEditProps, base?: Path): Promise<Catalog> {
		const url = new Path(props.url);
		const path = base ? url.join(base) : url;
		delete props.url;

		// A catalog born after this feature starts with automatic LFS on; a cloned or pre-existing
		// one has no `lfs` key and stays off until its owner turns it on.
		if (!props.lfs) props.lfs = { auto: true, exclude: [] };

		await this._fp.mkdir(path);
		// The only doc-root write that skips `ExcludedProps`, and it is safe because `props` comes
		// from the create form rather than from a scan. Route scan props through here and the git
		// flags leak back into the file.
		await this._fp.write(path.join(new Path(DOC_ROOT_FILENAME)), this._serializeProps(props));

		const entry = await this.getCatalogEntryByPath(url);
		return await entry.load();
	}

	async createCategory(
		path: Path,
		parent: Category,
		article?: { props: ArticleProps; content: string },
		catalog?: Catalog,
	): Promise<Category> {
		const shouldWriteIndex =
			!catalog?.props?.optionalCategoryIndex ||
			article?.content ||
			(article?.props && Object.values(article.props).filter(Boolean).length);

		shouldWriteIndex
			? await this._fp.write(path, article ? this.serialize(article) : "")
			: await this._fp.mkdir(path.parentDirectoryPath);

		return await this.makeCategory(path.parentDirectoryPath, parent, catalog, shouldWriteIndex ? path : null);
	}

	async createArticle(path: Path, parent: Category, initProps?: ArticleProps, catalog?: Catalog): Promise<Article> {
		// Known here and nowhere later: the article is handed content already read, so the lazy read never runs.
		const { props, content, bodyStartLine } = this.parseMarkdown(await this._fp.read(path));

		const stat = await this._fp.getStat(path);
		const article = await this.makeArticleByProps(
			path,
			initProps || props,
			content,
			parent,
			stat.mtimeMs,
			catalog,
			bodyStartLine,
		);

		return article;
	}

	async moveArticle(article: Article, path: Path): Promise<void> {
		await this._fp.move(article.ref.path, path);
	}

	async moveCategory(category: Category, path: Path): Promise<void> {
		await this._fp.move(category.ref.path.parentDirectoryPath, path);
	}

	/** Refuses aloud, before anything is changed, a settings save the catalog's file could not keep. */
	async assertCatalogWritable(catalog: BaseCatalog): Promise<void> {
		const path = catalog.getRootCategoryRef().path;
		if (!(await this._docrootIsReadable(path))) throw new CatalogPropsError(catalog.name, path.value);
	}

	async saveCatalog(catalog: BaseCatalog): Promise<void> {
		// Empty props would replace the catalog's settings with nothing. Read again, not flagged from
		// the scan: the file may have been broken since, by a pull or a hand edit.
		const docrootPath = catalog.getRootCategoryRef().path;
		if (!(await this._docrootIsReadable(docrootPath))) return;

		const props = catalog.props;
		delete (props as { link?: unknown }).link;

		const propsToSave = { ...props };
		ExcludedProps.forEach((key) => delete propsToSave[key]);
		await this._keepDocrootValuesOfRegisteredProps(catalog, propsToSave);

		const text = this._serializeProps(propsToSave);
		await this._fp.write(catalog.getRootCategoryRef().path, text);
		catalog.repo?.resetCachedStatus();
	}

	private async _keepDocrootValuesOfRegisteredProps(catalog: BaseCatalog, propsToSave: CatalogProps) {
		const registration = this._catalogRegistry.resolve(catalog.basePath);
		const registered = Object.keys(registration?.props ?? {});
		if (registration?.behavior.catalogTitle) registered.push("title");
		if (!registered.length) return;

		const docroot = catalog.getRootCategoryRef().path;
		const onDisk = (await this._fp.exists(docroot)) ? await this._parseYaml(docroot) : {};
		for (const key of registered) {
			if (key in onDisk) propsToSave[key] = onDisk[key];
			else delete propsToSave[key];
		}
	}

	@trace({ level: Level.Internal, selectArgs: ([path]) => [path] })
	/** Writes the article and reports where the body of what it wrote begins — `item-serialize` may
	 * change both props and content, so only the text written here has a known shape. */
	async saveArticle(
		path: Path,
		content: string,
		props: ArticleProps,
		canWrite?: () => boolean,
	): Promise<number | undefined> {
		const mutable = { content, props };
		await this.events.emit("item-serialize", { mutable });
		const text = this.serialize({ props: mutable.props, content: mutable.content });
		if (canWrite && !canWrite()) return undefined;
		await this._fp.write(path, text);
		return bodyStartLine(text);
	}

	async makeArticleByProps(
		path: Path,
		props: ArticleProps,
		content: string,
		parent: Category,
		lastModified: number,
		catalog?: Catalog,
		bodyStartLine?: number,
	): Promise<Article> {
		const articleCodeInCategory = parent.folderPath.subDirectory(path).stripDotsAndExtension;
		const logicPath = Path.join(parent.logicPath, articleCodeInCategory);

		return await this._createArticleByProps(
			props ?? {},
			parent,
			path,
			logicPath,
			content,
			lastModified,
			catalog,
			bodyStartLine,
		);
	}

	/** Builds an article that already has its content in hand — a fresh one, or one just moved. */
	private async _createArticleByProps(
		props: ArticleProps,
		parent: Category,
		path: Path,
		logicPath: string,
		content: string,
		lastModified?: number,
		catalog?: Catalog,
		bodyStartLine?: number,
	): Promise<Article> {
		const mutable = { content, props };
		await this.events.emit("item-read", { catalog, mutable });

		const article = new Article({
			ref: this._fp.getItemRef(path),
			parent,
			fs: this,
			lastModified: lastModified || 0,
			content: mutable.content,
			logicPath,
			props: mutable.props,
			bodyStartLine,
		});

		const mutableItem = { item: article };
		this._beforeItemCreate(catalog, mutableItem);

		markIdFileName(catalog, mutableItem.item, true);
		return mutableItem.item;
	}

	async makeCategory(path: Path, parent: Category, catalog: Catalog, indexPath?: Path): Promise<Category> {
		const parsed: MarkdownProps = indexPath
			? this.parseMarkdown(await this._fp.read(indexPath))
			: { props: {}, content: "" };

		const mutable = { props: parsed.props, content: parsed.content };
		await this.events.emit("item-read", { catalog, mutable });

		return await this._makeCategoryByProps(
			mutable.props,
			path,
			mutable.content,
			parent,
			catalog,
			indexPath,
			frontmatterFailure(parsed.error?.message, parsed.errorLine),
		);
	}

	/**
	 * Splits a markdown file into frontmatter props and body. A file whose frontmatter cannot be read
	 * is not an empty file: the body survives, only the props are lost, and `error` says so. Callers
	 * must not write such an article back — see `Article._save`.
	 */
	parseMarkdown(content: string): MarkdownProps {
		let error: Error;
		let errorLine: number;
		const readProps = (frontMatter: string) => {
			try {
				const props = yaml.load(frontMatter);
				if (props && typeof props !== "object") throw new Error("frontmatter is not a mapping");
				return (props as object) ?? {};
			} catch (e) {
				error = e instanceof Error ? e : new Error(String(e));
				const markLine = (e as { mark?: { line?: number } })?.mark?.line;
				if (typeof markLine === "number") errorLine = yamlErrorLine(content, frontMatter, markLine);
				return {};
			}
		};

		let md: matter.GrayMatterFile<string>;
		try {
			md = matter(content, { engines: { yaml: readProps } });
		} catch (e) {
			// `---toml` and the like: gray-matter throws before any engine runs.
			error = e instanceof Error ? e : new Error(String(e));
			return { props: {}, content: "", error, bodyStartLine: bodyStartLine(content) };
		}
		return {
			props: md.data as ArticleProps,
			content: md.content.trim(),
			error,
			errorLine,
			bodyStartLine: bodyStartLine(content),
		};
	}

	serialize(props: MarkdownProps): string {
		const body = props.content.trimEnd();
		return `---\n${this._serializeProps(props.props)}---\n${body ? `\n${body}\n` : ""}`;
	}

	/**
	 * A branch merge/sync can leave both `foo.md` (article) and `foo/_index.md` (category) in one
	 * parent directory — same logical name, duplicate logicPath, ambiguous links. Healing is only
	 * legal on a writable on-disk catalog: never for a read-only file structure, a git-tree
	 * (revision) provider, or static/cli environments.
	 */
	private _canHealCollisions(catalogBasePath: Path): boolean {
		if (this._isReadOnly) return false;
		const env = getExecutingEnvironment();
		if (env === "static" || env === "cli") return false;
		const fp = this._fp.at(catalogBasePath);
		return fp.kind !== "git" && !fp.isReadOnly;
	}

	/**
	 * Heals one article/category name collision (`foo.md` next to `foo/_index.md`). If the category
	 * index has no own body, the article (frontmatter + content) is folded into `foo/_index.md` and
	 * `foo.md` is deleted; otherwise the category wins the name and the article is renamed to a
	 * unique sibling name. The resulting path movement is recorded so link repointing can run once
	 * the catalog is fully hydrated (see the `catalog-collision-healed` event). Mutates disk;
	 * callers must check `_canHealCollisions` first.
	 */
	private async _healArticleCategoryCollision(
		articlePath: Path,
		categoryIndexPath: Path,
		catalog: Catalog,
	): Promise<{ action: "fold" } | { action: "rename"; newArticlePath: Path }> {
		const article = this.parseMarkdown(await this._fp.read(articlePath));

		// A fold rewrites the article from its props, and props that never parsed are empty. Renaming
		// resolves the collision without touching the file, leaving it repairable.
		if (article.error)
			addEvent("collision-fold-skipped", Level.Internal, {
				article: articlePath.value,
				error: article.error.message,
			});

		if (!article.error && (await this._categoryIndexHasNoContent(categoryIndexPath))) {
			// Fold the article's body into the section index, but keep the section's own frontmatter
			// (`order`/`title` on `foo/_index.md` may legitimately diverge from `foo.md` after a
			// merge/sync). The article's props only fill keys the section doesn't set, so structural
			// data on the section side is never silently overwritten.
			const index = this.parseMarkdown(await this._fp.read(categoryIndexPath));
			const merged = { props: { ...article.props, ...index.props }, content: article.content };
			await this._fp.write(categoryIndexPath, this.serialize(merged));
			await this._fp.delete(articlePath);
			this._pushCollisionMovement(catalog, { oldPath: articlePath, newPath: categoryIndexPath });
			addEvent("collision-fold", Level.Internal, { article: articlePath.value, index: categoryIndexPath.value });
			return { action: "fold" };
		}

		const parentDir = articlePath.parentDirectoryPath;
		const siblings = (await this._fp.readdir(parentDir)).map((name) => name.replace(/\.md$/, ""));
		const newName = uniqueName(articlePath.name, siblings);
		const newArticlePath = parentDir.join(new Path(`${newName}.md`));
		await this._fp.move(articlePath, newArticlePath);
		this._pushCollisionMovement(catalog, { oldPath: articlePath, newPath: newArticlePath });
		addEvent("collision-rename", Level.Internal, { article: articlePath.value, renamed: newArticlePath.value });
		return { action: "rename", newArticlePath };
	}

	/** No own content = missing index or a body that is empty/whitespace (frontmatter-only counts as empty). */
	private async _categoryIndexHasNoContent(indexPath: Path): Promise<boolean> {
		if (!(await this._fp.exists(indexPath))) return true;
		const { content, error } = this.parseMarkdown((await this._fp.read(indexPath)) ?? "");
		// unparsable frontmatter — never treat as empty, a fold would destroy it
		return !error && !content;
	}

	private _pushCollisionMovement(catalog: Catalog, movement: CollisionMovement): void {
		const movements = this._collisionMovements.get(catalog);
		if (movements) movements.push(movement);
		else this._collisionMovements.set(catalog, [movement]);
	}

	private async _emitCollisionHealed(catalog: Catalog): Promise<void> {
		const movements = this._collisionMovements.get(catalog);
		if (!movements?.length) return;
		this._collisionMovements.delete(catalog);
		await this._events.emit("catalog-collision-healed", { fs: this, catalog, movements });
	}

	private async _getCatalogByEntry(entry: CatalogEntry): Promise<Catalog> {
		assert(entry, "cannot resolve catalog from entry; entry is undefined");

		const docrootRel = entry.props.docrootIsNoneExistent
			? null
			: (entry.basePath.subDirectory(entry.getRootCategoryRef().path)?.value ?? null);

		// Same guard as `getCatalogByPath`: an entry outlives the directory it was read from, and a
		// catalog opened after its directory was removed would otherwise hydrate as empty.
		await this._assertReadable(entry.basePath);

		const tree = await this._backend.scanCatalog(entry.basePath, { docrootRel });

		return await this._hydrateCatalogFromTree(entry, tree);
	}

	/**
	 * Scanning a path that is gone yields an empty tree, not an error, and the caller would then
	 * register an empty catalog over a live one — `Workspace._reloadCatalog` reloads by path and would
	 * wipe the very catalog it was refreshing. Only `getCatalogByPath` offers an opt-out, which
	 * `ScopedCatalogs` takes because a git-scoped path has no on-disk directory by design; loading a
	 * catalog from an entry always checks.
	 *
	 * It deliberately resolves through mounts, and that is load-bearing: a version-scoped catalog
	 * (`mycat:releases%2Fv1.0`) fails `exists`, which answers from the root disk mount, and passes only
	 * because `findDocroot` reads through the mounted git provider. Both checks are required.
	 */
	private async _assertReadable(path: Path): Promise<void> {
		if (await this._fp.exists(path)) return;
		if (await findDocroot(this._fp, path)) return;
		throw new Error(`cannot read catalog: nothing at '${path.value}'`);
	}

	/**
	 * Whatever listens for one catalog's items listens on that catalog: on the structure it would be asked about the
	 * items of every catalog, and a listener per catalog makes building them all cost catalogs × items.
	 */
	private _beforeItemCreate(catalog: Catalog, mutableItem: { item: Item }) {
		this.events.emitSync("before-item-create", { catalog, mutableItem });
		catalog?.events.emitSync("item-attached", { catalog, item: mutableItem.item });
	}

	private _bindCatalogEvents(catalog: Catalog) {
		catalog.events.on("item-moved", (args) => this.events.emit("item-moved", args));
		catalog.events.on("item-created", (args) => this.events.emit("item-created", args));
		catalog.events.on("item-deleted", (args) => this.events.emit("item-deleted", args));
		catalog.events.on("item-props-updated", (args) => this.events.emit("item-props-updated", args));
		catalog.events.on("item-order-updated", (args) => this.events.emit("item-order-updated", args));
	}

	private _makeEntryFromTree(basePath: Path, tree: CatalogTreeDto, initProps: CatalogProps): CatalogEntry {
		const docrootPath = basePath.join(new Path(tree.docrootRel ?? DOC_ROOT_FILENAME));
		const props: CatalogProps = tree.docrootRel ? tree.catalogProps : this._defaultProps(basePath);
		return this._makeCatalogEntry(basePath, docrootPath, { ...initProps, ...props });
	}

	@trace({ level: Level.Internal, omitArgs: true, omitResult: true })
	private async _hydrateCatalogFromTree(entry: CatalogEntry, tree: CatalogTreeDto): Promise<Catalog> {
		const rootCategory = new Category({
			ref: this._fp.getItemRef(entry.getRootCategoryRef().path),
			parent: null,
			content: null,
			props: entry.props,
			items: [],
			logicPath: entry.name,
			directory: entry.getRootCategoryDirectoryPath(),
			fs: this,
			lastModified: 0,
		});

		const catalog = new Catalog({
			name: entry.name,
			root: rootCategory,
			rootCaterogyRef: rootCategory.ref,
			basePath: entry.basePath,
			fs: this,
			fp: this._fp.at(entry.basePath) as FileProvider,
			isReadOnly: this._isReadOnly,
			behavior: entry.behavior,
			scan: { complete: tree.complete !== false, revision: tree.revision },
		});

		const rootMutable = { item: rootCategory };
		this._beforeItemCreate(catalog, rootMutable);

		await this._hydrateChildren(tree.children, rootCategory, catalog, entry.basePath);

		catalog.bindItemEvents();
		this._bindCatalogEvents(catalog);

		await this._emitCollisionHealed(catalog);

		await catalog.events.emit("catalog-read", { catalog });
		await this.events.emit("catalog-read", { fs: this, catalog });

		return catalog;
	}

	private async _hydrateChildren(
		children: NodeDto[],
		parent: Category,
		catalog: Catalog,
		basePath: Path,
	): Promise<void> {
		const resolvedChildren = await this._healCollisions(children, catalog, basePath);
		for (const child of resolvedChildren) {
			if (child.kind === "article") {
				const article = await this._hydrateArticle(child, parent, catalog, basePath);
				if (!article) continue;

				const passFilter = await this._events.emit("item-filter", {
					fs: this,
					catalogProps: catalog.props,
					parent,
					item: article,
				});
				if (passFilter) parent.items.push(article);
				continue;
			}

			if (!child.hasIndex && !catalog.props.optionalCategoryIndex) {
				await this._hydrateChildren(child.children, parent, catalog, basePath);
				continue;
			}

			const category = await this._hydrateCategory(child, parent, catalog, basePath);
			if (!category) continue;

			const passFilter = await this._events.emit("item-filter", {
				fs: this,
				catalogProps: catalog.props,
				parent,
				item: category,
			});
			if (!passFilter) continue;

			const passCategoryFilter = await this._events.emit("category-filter", {
				fs: this,
				catalogProps: catalog.props,
				parent,
				item: category,
			});

			if (passCategoryFilter) {
				parent.items.push(category);
				continue;
			}

			const orders = parent.items.map((i) => i.order);
			category.items.reduce((prev, item) => {
				setItemProp(item.props, "order", roundedOrderAfter(orders, prev));
				return item.props.order;
			}, category.order);
			parent.items.push(...category.items);
		}

		await parent.sortItems("no-sort");
	}

	/** Resolves article/category name collisions among sibling nodes of a scanned tree. */
	private async _healCollisions(children: NodeDto[], catalog: Catalog, basePath: Path): Promise<NodeDto[]> {
		const categories = new Map<string, CategoryNodeDto>();
		for (const child of children) {
			if (child.kind === "category" && child.hasIndex) categories.set(new Path(child.directory).name, child);
		}
		if (!categories.size) return children;

		let conflictedPaths: Set<string> | null = null;
		const out: NodeDto[] = [];
		for (const child of children) {
			if (child.kind !== "article") {
				out.push(child);
				continue;
			}

			const relPath = new Path(child.relPath);
			const categoryNode = categories.get(relPath.name);
			if (!categoryNode || !this._canHealCollisions(catalog.basePath)) {
				out.push(child);
				continue;
			}

			const articlePath = basePath.join(relPath);
			conflictedPaths ??= await readOpenConflictPaths(this._fp, catalog.basePath);
			const repoRelPath = (catalog.basePath.subDirectory(articlePath) ?? relPath).value;
			if (conflictsWithPath(repoRelPath, conflictedPaths)) {
				out.push(child);
				continue;
			}

			const indexPath = basePath.join(new Path(categoryNode.relPath));
			const healed = await this._healArticleCategoryCollision(articlePath, indexPath, catalog);
			if (healed.action === "fold") {
				categoryNode.frontMatter = this.parseMarkdown(await this._fp.read(indexPath)).props;
				continue;
			}

			child.relPath = relPath.parentDirectoryPath.join(new Path(healed.newArticlePath.nameWithExtension)).value;
			out.push(child);
		}
		return out;
	}

	private async _hydrateArticle(
		node: ArticleNodeDto,
		parent: Category,
		catalog: Catalog,
		basePath: Path,
	): Promise<Article | null> {
		const absPath = basePath.join(new Path(node.relPath));
		const articleCodeInCategory = parent.folderPath.subDirectory(absPath).name;
		const logicPath = Path.join(parent.logicPath, articleCodeInCategory);

		if (node.parseError)
			addEvent("frontmatter-parse-failed", Level.Internal, { path: node.relPath, error: node.parseError });

		const mutable = { content: "", props: node.frontMatter as ArticleProps };
		await this.events.emit("item-read", { catalog, mutable });

		const article = new Article({
			ref: this._fp.getItemRef(absPath),
			parent,
			fs: this,
			lastModified: 0,
			content: null,
			props: mutable.props,
			logicPath,
			error: frontmatterFailure(node.parseError),
			diskSignature: node.signature,
			commentsFile: node.commentsFile,
		});

		const mutableItem = { item: article };
		this._beforeItemCreate(catalog, mutableItem);

		markIdFileName(catalog, mutableItem.item, true);
		return mutableItem.item as Article;
	}

	private async _hydrateCategory(
		node: CategoryNodeDto,
		parent: Category,
		catalog: Catalog,
		basePath: Path,
	): Promise<Category | null> {
		const indexPath = node.hasIndex ? basePath.join(new Path(node.relPath)) : null;
		const folderPath = basePath.join(new Path(node.directory));
		const logicPath = Path.join(
			parent.logicPath,
			indexPath
				? parent.ref.path.parentDirectoryPath.subDirectory(indexPath.parentDirectoryPath).value
				: folderPath.name,
		);

		const mutable = { content: "", props: node.frontMatter as CategoryProps };
		await this.events.emit("item-read", { catalog, mutable });

		const category = new Category({
			ref: this._fp.getItemRef(indexPath ?? folderPath.join(new Path(CATEGORY_ROOT_FILENAME))),
			parent,
			content: null,
			props: mutable.props,
			logicPath,
			directory: folderPath,
			items: [],
			lastModified: 0,
			fs: this,
			// A section is an article with children, and is marked the same way.
			error: frontmatterFailure(node.parseError),
			diskSignature: node.signature,
			commentsFile: node.commentsFile,
		});

		await this._hydrateChildren(node.children, category, catalog, basePath);

		const mutableItem = { item: category };
		this._beforeItemCreate(catalog, mutableItem);

		if (!node.hasIndex) category.props.shouldBeCreated = true;

		showTopCategoryTitle(catalog, mutableItem.item as Category);
		markIdFileName(catalog, mutableItem.item, node.hasIndex);
		return mutableItem.item as Category;
	}

	private async _makeCategoryByProps(
		props: CategoryProps,
		path: Path,
		content: string,
		parent: Category,
		catalog: Catalog,
		indexPath?: Path,
		error?: FrontmatterFailure,
	): Promise<Category> {
		const logicPath = Path.join(
			parent.logicPath,
			indexPath
				? parent.ref.path.parentDirectoryPath.subDirectory(indexPath.parentDirectoryPath).value
				: path.name,
		);

		const category = new Category({
			ref: this._fp.getItemRef(indexPath ?? path.join(new Path(CATEGORY_ROOT_FILENAME))),
			parent,
			content,
			props,
			logicPath,
			directory: path,
			items: [],
			lastModified: 0,
			fs: this,
			error,
		});
		await this._hydrateChildren(await this._backend.scanDirectory(path), category, catalog, path);

		const mutableItem = { item: category };
		this._beforeItemCreate(catalog, mutableItem);

		if (catalog) showTopCategoryTitle(catalog, mutableItem.item);
		markIdFileName(catalog, mutableItem.item, !!indexPath);
		return mutableItem.item;
	}

	/** Whether the catalog's own file can still be read; a missing one is not the same as a broken one. */
	private async _docrootIsReadable(path: Path): Promise<boolean> {
		if (!(await this._fp.exists(path))) return true;
		try {
			if (isCatalogProps(yaml.load(await this._fp.read(path)))) return true;
			addEvent("catalog-save-skipped", Level.Commands, { path: path.value, error: "not a mapping" });
			return false;
		} catch (e) {
			addEvent("catalog-save-skipped", Level.Commands, { path: path.value, error: String(e) });
			return false;
		}
	}

	private async _parseYaml(path: Path): Promise<CatalogProps> {
		try {
			const props = yaml.load(await this._fp.read(path));
			return isCatalogProps(props) && props ? props : {};
		} catch (e) {
			addEvent("yaml-unreadable", Level.Internal, { path: path.value, error: String(e) });
			return {};
		}
	}

	private _defaultProps(path: Path): CatalogProps {
		return {
			title: path.name,
			optionalCategoryIndex: true,
			docrootIsNoneExistent: true,
		};
	}

	private _serializeProps(props: FSProps): string {
		// Drop only props that carry nothing. `false` and `0` are values, not absence: dropping them by
		// truthiness lost `expanded: false`, `order: 0` (the top position) and `orderAsc: false` (a
		// descending category), silently rewriting a file that carried one.
		// An empty list is absence too — it reaches props from the editor's own model, and writing it
		// turns every save into a frontmatter diff.
		const p = Object.fromEntries(
			Object.entries(props).filter(
				([, v]) => v !== undefined && v !== null && v !== "" && !(Array.isArray(v) && v.length === 0),
			),
		);
		delete p.welcome;
		if (p.lang === resolveLanguage()) delete p.lang;
		// Keys keep the position they were read in — no reordering. The scan hands props over in
		// file order, so rewriting an untouched article reproduces its frontmatter byte for byte
		// instead of showing up as a spurious diff (gram-ax/gramax#879). Placing a key that is new
		// to the file is the job of whoever adds it — `setItemProp` seats a brand-new lead key in
		// the lead group rather than letting JS append it under the author's own keys.
		if (!Array.isArray(p.aliases)) return yaml.dump(p, { quotingType: '"' });
		// Each key is dumped on its own so `aliases` can be written one alias per line in its place.
		return Object.entries(p)
			.map(([key, value]) =>
				key === "aliases" && Array.isArray(value)
					? serializeAliases(value)
					: yaml.dump({ [key]: value }, { quotingType: '"' }),
			)
			.join("");
	}
}
