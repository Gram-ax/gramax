import { CATEGORY_ROOT_FILENAME } from "@app/config/const";
import { type IconCode, LucideIcon } from "@components/Atoms/Icon/LucideIcon";
import type Context from "@core/Context/Context";
import type { AliasDiagnostic } from "@core/FileStructue/Alias/AliasIndex";
import type { Article } from "@core/FileStructue/Article/Article";
import { type CatalogErrorGroupKey, CatalogErrorGroups } from "@core/FileStructue/Catalog/CatalogErrorGroups";
import type ContextualCatalog from "@core/FileStructue/Catalog/ContextualCatalog";
import type { ReadonlyBaseCatalog } from "@core/FileStructue/Catalog/ReadonlyCatalog";
import RouterPathProvider from "@core/RouterPath/RouterPathProvider";
import safeDecode from "@core/utils/safeDecode";
import articleHealthchecks from "@ext/healthcheck/logic/articleHealthchecks";
import { isMissingTitle } from "@ext/healthcheck/logic/healthcheckTargets";
import t from "@ext/localization/locale/translate";
import type { RenderableTreeNode } from "@ext/markdown/core/render/logic/Markdoc";
import getTocItems, {
	collapseTocItems,
	getLevelTocItemsByRenderableTree,
} from "@ext/navigation/article/logic/createTocItems";
import RuleProvider from "@ext/rules/RuleProvider";
import type { JSONContent } from "@tiptap/core";
import type FileProvider from "../../../logic/FileProvider/model/FileProvider";
import Path from "../../../logic/FileProvider/Path/Path";
import type { Item } from "../../../logic/FileStructue/Item/Item";
import ResourceExtensions from "../../../logic/Resource/ResourceExtensions";

export type CatalogErrors = Record<CatalogErrorGroupKey, CatalogError[]>;

export interface CatalogError {
	code: string;
	message: string;
	args?: CatalogErrorArgs;
}

export interface CatalogErrorArgs {
	value: string;
	editorLink: string;
	title: string;
	logicPath: string;
	/** Short explanation shown next to the value; the value itself stays a bare identifier. */
	hint?: string;
	isText?: boolean;
	/** The file path the caller asked about; set only when the check runs over a list of files. */
	filePath?: string;
}

/** One article of a list check, with the file path the caller sent for it. */
export interface HealthcheckTarget {
	item: Article;
	filePath: string;
}

class Healthcheck {
	private _catalogContentItems: Article[] = [];
	/** logicPath → file path the caller sent; empty when the whole catalog is checked. */
	private _filePaths = new Map<string, string>();
	private _listMode = false;
	/** One on-demand parse per article: links checked in parallel wait for it, and a failed parse is not retried. */
	private _parsing = new Map<Article, Promise<void>>();
	constructor(
		private _fp: FileProvider,
		private _catalog: ContextualCatalog,
		private _editorUrl: string,
		/** Parses an article that a list check reaches without having parsed it, e.g. the target of an anchor link. */
		private _parse?: (article: Article) => Promise<void>,
	) {}

	private _errors: CatalogErrors;

	/**
	 * Checks the whole catalog, or only `targets` when they are given. A list check ignores the
	 * item filters: a hidden article or one outside the current view is published all the same.
	 */
	async checkCatalog(targets?: HealthcheckTarget[]): Promise<CatalogErrors> {
		if (!this._catalog) return {} as CatalogErrors;
		this._listMode = targets !== undefined;
		this._filePaths = new Map(targets?.map(({ item, filePath }) => [item.logicPath, filePath]));
		this._parsing = new Map();
		this._errors = Object.fromEntries(Object.keys(CatalogErrorGroups).map((group) => [group, []])) as CatalogErrors;
		const rp = new RuleProvider(this._catalog.ctx);
		const ctx = this._catalog.ctx;
		const filters = rp.getItemFilters();

		this._catalogContentItems = targets ? this._catalog.deref.getContentItems() : this._catalog.getContentItems();
		const items = targets?.map(({ item }) => item) ?? this._catalogContentItems;

		for (const item of items) {
			if (!targets && !filters.every((f) => f(item, this._catalog))) continue;

			await item.parsedContent.read(async (p) => {
				if (!p) {
					this._errors.markup.push(
						this._getRefCatalogError({
							value: t("markdown-error"),
							logicPath: item.logicPath,
							title: item.getTitle() ?? new Path(item.logicPath).name,
							editorLink: await this._getErrorLink(this._catalog, item),
							isText: true,
						}),
					);
					return;
				}

				const manager = p.parsedContext.getLinkManager();
				const { linkResources, resources } = manager;

				for (const resource of p.parsedContext.getResourceManager().resources) {
					if (resource.value.endsWith(".comments.yaml")) await this._checkComments(item, ctx);
					await this._checkResource(item, resource);
				}

				for (const resource of resources) {
					const linksToCheck = this._getLinksToCheck(resource, linkResources);
					await linksToCheck.forEachAsync(async ({ resource, hash }) =>
						this._checkResourceLink(item, resource, hash),
					);
				}

				for (const iconCode of p.parsedContext.icons) {
					await this._checkIcons(item, iconCode);
				}

				await this._checkUnsupported(item, p.renderTree);
				await this._checkTitle(item);
				await this._checkByArticleHealthchecks(item, p.editTree);
			});
		}

		this._errors.unsupported = this._groupAndRename(this._errors.unsupported);

		const categories = this._catalog.getCategories();
		for (const category of categories) {
			if (
				this._listMode
					? !this._filePaths.has(category.logicPath)
					: !filters.every((f) => f(category, this._catalog))
			)
				continue;

			const refs = category?.props?.refs;

			if (refs) {
				for (const key of Object.keys(refs)) {
					const refPath = new Path(refs[key]);
					const fileNamePath = new Path(`${refPath.name}.md`);
					const directoryPath = refPath.parentDirectoryPath;
					const filePath = category.ref.path.parentDirectoryPath.join(directoryPath, fileNamePath);
					let refExists: boolean;
					try {
						refExists = await this._fp.exists(filePath);
					} catch {
						refExists = false;
					}
					if (!refExists) {
						this._errors.links.push(
							this._getRefCatalogError({
								value: refs[key],
								editorLink: await this._getErrorLink(this._catalog, category),
								title: category.getTitle() ?? new Path(category.logicPath).name,
								logicPath: category.logicPath,
							}),
						);
					}
				}
			}
		}
		await this._checkAliases();
		this._catalogContentItems = [];
		return this._errors;
	}

	private async _checkAliases(): Promise<void> {
		const deref = this._catalog.deref;
		for (const diagnostic of deref?.aliases?.diagnostics() ?? []) {
			const ownerLogicPath = diagnostic.kind === "duplicate" ? diagnostic.loser : diagnostic.owner;
			if (this._listMode && !this._filePaths.has(ownerLogicPath)) continue;
			const owner = this._catalog.findArticle(ownerLogicPath, []);
			this._errors.aliases.push(
				this._getRefCatalogError({
					value: deref.relativeLogicPath(diagnostic.path),
					hint: this._getAliasHint(diagnostic, (path: string) => deref.relativeLogicPath(path)),
					logicPath: ownerLogicPath,
					title: owner?.getTitle() ?? new Path(ownerLogicPath).name,
					editorLink: owner ? await this._getErrorLink(this._catalog, owner) : "",
				}),
			);
		}
	}

	private _getAliasHint(diagnostic: AliasDiagnostic, relative: (logicPath: string) => string): string {
		switch (diagnostic.kind) {
			case "self-alias":
				return t("alias-self");
			case "shadowed-by-real":
				return t("alias-shadowed");
			// The replacements are closures on purpose: both values come from the catalog itself,
			// so a $& or $1 inside a path or a frontmatter date would otherwise be read as a
			// substitution pattern and the reader would see the pattern instead of the value.
			case "duplicate":
				return t("alias-duplicate").replace("{{winner}}", () => relative(diagnostic.winner));
			case "broken-moved":
				return t("alias-broken-moved").replace("{{moved}}", () => diagnostic.moved);
		}
	}

	private _getRefCatalogError = (args?: CatalogErrorArgs) => {
		const filePath = this._filePaths.get(args?.logicPath);
		return {
			code: "InvalidRef",
			message: "Invalid reference detected!",
			args: filePath ? { ...args, filePath } : args,
		};
	};

	private async _checkTitle(item: Article) {
		if (!isMissingTitle(this._catalog, item)) return;
		this._errors.title.push(
			this._getRefCatalogError({
				value: t("missing-title-hint"),
				logicPath: item.logicPath,
				title: item.getTitle(),
				editorLink: await this._getErrorLink(this._catalog, item),
				isText: true,
			}),
		);
	}

	private _getLinksToCheck(
		resource: Path,
		linkResources: { resource: Path; hash?: string }[],
	): { resource: Path; hash?: string }[] {
		if (!linkResources.length) return [{ resource }];

		const linkedResources = linkResources.filter((lr) => lr.resource.value === resource.value);
		return linkedResources.length ? linkedResources : [{ resource }];
	}

	private _pathExists = async (item: Article, resource: Path) => {
		const path = !resource.extension ? resource.join(new Path(CATEGORY_ROOT_FILENAME)) : resource;
		try {
			return await item.parsedContent.read((p) => p.parsedContext.getResourceManager().exists(path));
		} catch {
			// A path that climbs above the catalog root fails the probe with
			// WouldEscape — report the link as broken instead of aborting (#813).
			return false;
		}
	};

	private _getArticleByResourcePath = async (item: Article, resource: Path): Promise<Article | undefined> => {
		const path = !resource.extension ? resource.join(new Path(CATEGORY_ROOT_FILENAME)) : resource;
		const absolutePath = await item.parsedContent.read((p) =>
			p.parsedContext.getResourceManager().getAbsolutePath(path),
		);

		return this._catalogContentItems.find((catalogItem) => catalogItem.ref.path.value === absolutePath.value);
	};

	private async _checkResourceLink(item: Article, resource: Path, hash?: string) {
		const isExist = await this._pathExists(item, resource);
		const errorValue = hash ? `${resource.value}${hash}` : resource.value;
		const formattedErrorValue = errorValue.replace(/(?:\.\.\/)+/g, "");
		const pushError = async () => {
			this._errors.links.push(
				this._getRefCatalogError({
					value: formattedErrorValue,
					logicPath: item.logicPath,
					title: item.getTitle(),
					editorLink: await this._getErrorLink(this._catalog, item),
				}),
			);
		};

		if (!isExist) return pushError();

		if (hash) {
			const article = await this._getArticleByResourcePath(item, resource);
			if (!article) return pushError();
			if (this._parse) await this._parseOnce(article);

			const anchor = safeDecode(hash);
			const headings = await article.parsedContent.read((p) => {
				const renderTree = p?.renderTree;
				if (!renderTree || typeof renderTree === "string") return [];
				return collapseTocItems(getTocItems(getLevelTocItemsByRenderableTree(renderTree.children)));
			});
			if (headings.some(({ url }) => url === anchor)) return;
			const anchors = await article.parsedContent.read((p) =>
				articleHealthchecks.flatMap(({ anchors }) => anchors?.(p?.editTree) ?? []),
			);
			if (!anchors.includes(anchor.replace(/^#/, ""))) return pushError();
		}
	}

	private async _checkByArticleHealthchecks(item: Article, editTree: JSONContent) {
		if (!editTree) return;
		for (const { group, check } of articleHealthchecks) {
			for (const { value, hint } of check(editTree)) {
				this._errors[group.type].push(
					this._getRefCatalogError({
						value,
						hint,
						logicPath: item.logicPath,
						title: item.getTitle() ?? new Path(item.logicPath).name,
						editorLink: await this._getErrorLink(this._catalog, item),
					}),
				);
			}
		}
	}

	private _parseOnce(article: Article): Promise<void> {
		let parsing = this._parsing.get(article);
		if (!parsing) {
			parsing = (async () => {
				if (!(await article.parsedContent.read((p) => !!p))) await this._parse(article);
			})();
			this._parsing.set(article, parsing);
		}
		return parsing;
	}

	private _checkResource = async (item: Article, resource: Path) => {
		if (await this._pathExists(item, resource)) return;

		const refCatalogError = this._getRefCatalogError({
			value: resource.value,
			logicPath: item.logicPath,
			title: item.getTitle(),
			editorLink: await this._getErrorLink(this._catalog, item),
		});

		if (ResourceExtensions.diagrams.includes(resource.extension))
			return this._errors.diagrams.push(refCatalogError);

		if (ResourceExtensions.images.includes(resource.extension)) return this._errors.images.push(refCatalogError);
	};

	private _getErrorLink = async (catalog: ReadonlyBaseCatalog, item: Item): Promise<string> => {
		return `${this._editorUrl}/${RouterPathProvider.getPathname(await catalog.getPathnameData(item)).value}`;
	};

	private async _checkIcons(item: Article, code: string) {
		if (
			(await this._catalog.customProviders.iconProvider.getIconByCode(code)) ||
			(await LucideIcon(code as IconCode))
		)
			return;
		this._errors.icons.push(
			this._getRefCatalogError({
				value: code,
				logicPath: item.logicPath,
				title: item.getTitle(),
				editorLink: await this._getErrorLink(this._catalog, item),
			}),
		);
	}

	private async _checkComments(item: Article, ctx: Context) {
		const commentProvider = this._catalog.customProviders.commentProvider;
		const comments = await commentProvider.getComments(item.ref.path);
		if (!comments) return;
		const formatter = new Intl.DateTimeFormat(ctx.contentLanguage, {
			year: "numeric",
			month: "numeric",
			day: "numeric",
			hour: "2-digit",
			minute: "2-digit",
			second: "2-digit",
		});

		for (const id of Object.keys(comments)) {
			if (commentProvider.isAssigned(id, item.ref.path)) continue;
			const comment = comments[id].parsedData;
			const value = `${comment.comment.user.name}<${comment.comment.user.mail}> ${formatter.format(new Date(comment.comment.dateTime))}`;

			this._errors.comments.push(
				this._getRefCatalogError({
					value,
					logicPath: item.logicPath,
					title: item.getTitle(),
					editorLink: await this._getErrorLink(this._catalog, item),
				}),
			);
		}
	}

	private _checkUnsupported = async (item: Article, tree: RenderableTreeNode) => {
		if (!tree || typeof tree === "string") return;

		if (tree.name === "Unsupported") {
			this._errors.unsupported.push(
				this._getRefCatalogError({
					value: tree?.attributes?.type,
					logicPath: item.logicPath,
					title: item.getTitle(),
					editorLink: await this._getErrorLink(this._catalog, item),
				}),
			);
		}

		if (tree.children) {
			await Promise.all(tree.children.map((n) => this._checkUnsupported(item, n)));
		}
	};

	private _groupAndRename(arr: CatalogError[]): CatalogError[] {
		const grouped: { [key: string]: CatalogError & { count: number } } = {};

		arr.forEach((item) => {
			const key = `${item.args.value}_${item.args.logicPath}`;
			if (!grouped[key]) {
				grouped[key] = { ...item, count: 1 };
			} else {
				grouped[key].count += 1;
			}
		});

		return Object.values(grouped).map((item) => {
			if (item.count > 0) {
				item.args.value = `${item.args.value} (${item.count})`;
			}
			delete item.count;
			return item;
		});
	}
}

export default Healthcheck;
