import { getExecutingEnvironment } from "@app/resolveModule/env";
import { resolvePersonalLayout } from "@components/HomePage/utils/sharedWidgets";
import { createEventEmitter } from "@core/Event/EventEmitter";
import { basePortalProps } from "@core/FileStructue/Catalog/basePortalProps";
import {
	type ClientCatalogBehavior,
	isReadOnlyItem,
	toClientCatalogBehavior,
} from "@core/FileStructue/Catalog/CatalogBehavior";
import type ContextualCatalog from "@core/FileStructue/Catalog/ContextualCatalog";
import type { PortalProps } from "@core/FileStructue/Catalog/portalProps";
import type { Category } from "@core/FileStructue/Category/Category";
import { ItemType } from "@core/FileStructue/Item/ItemType";
import HiddenRules from "@core/FileStructue/Rules/HiddenRules/HiddenRule";
import type { AutoLfsProps } from "@core/GitLfs/logic/autoLfsAttachments";
import type CustomArticlePresenter from "@core/SitePresenter/CustomArticlePresenter";
import { StandInArticle } from "@core/SitePresenter/CustomArticlePresenter";
import SitePresenterEventHandlers from "@core/SitePresenter/events/SitePresenterEventHandlers";
import LastVisited from "@core/SitePresenter/LastVisited";
import type SitePresenterEvents from "@core/SitePresenter/SitePresenterEvents";
import getBuildRepositoryError from "@core/utils/getBuildRepositoryError";
import getPageBranchName from "@core/utils/getPageBranchName";
import homeSections from "@core/utils/homeSections";
import { isEditorInstance } from "@core-ui/utils/isEditorInstance";
import CatalogViewRules from "@ext/catalog/views/logic/rules/CatalogViewRules";
import type { CatalogView } from "@ext/catalog/views/models/CatalogViews";
import type { AvailableCatalog } from "@ext/enterprise/types/AvailableCatalog";
import { getArticleDiffSideBarData } from "@ext/git/core/Diff/logic/utils/getArticleDiffSideBarData";
import type { RefInfo, TreeReadScope } from "@ext/git/core/GitCommands/model/GitCommandsModel";
import type GitRepositoryProvider from "@ext/git/core/Repository/RepositoryProvider";
import { catalogHasItems, isLanguageCategory, resolveRootCategory } from "@ext/localization/core/catalogExt";
import findLanguageVersions from "@ext/localization/core/findLanguageVersions";
import { convertContentToUiLanguage } from "@ext/localization/locale/translate";
import { addEvent, Level, traced } from "@ext/loggers/opentelemetry";
import { Syntax } from "@ext/markdown/core/edit/logic/Formatter/Formatters/typeFormats/model/Syntax";
import getArticleWithTitle from "@ext/markdown/elements/article/edit/logic/getArticleWithTitle";
import { getStoredQuestionsByContent } from "@ext/markdown/elements/question/render/logic/getStoredQuestionsByContent";
import type { StoredQuestion } from "@ext/markdown/elements/question/render/logic/QuestionsStore";
import extractDescriptionFromTree from "@ext/markdown/elementsUtils/extractDescriptionFromTree";
import sortCatalogLinks from "@ext/navigation/catalog/main/logic/sortCatalogLinks";
import NavigationEventHandlers from "@ext/navigation/events/NavigationEventHandlers";
import getAllCatalogProperties from "@ext/properties/logic/getAllCatalogProps";
import type { Property, PropertyID, PropertyValue } from "@ext/properties/models";
import type { QuizSettings } from "@ext/quiz/models/types";
import RuleProvider from "@ext/rules/RuleProvider";
import SecurityRules from "@ext/security/logic/SecurityRules";
import { getEmbeddedTemplateProperties } from "@ext/templates/logic/getTemplateProperties";
import type { TemplateField } from "@ext/templates/models/types";
import { GitTreeScopeParser } from "@ext/versioning/GitTreeScopeParser";
import type { FileStatus } from "@ext/Watchers/model/FileStatus";
import { resolveWorkspaceLayout } from "@ext/workspace/layout/workspaceLayout";
import type { Workspace } from "@ext/workspace/Workspace";
import type { WorkspaceConfig, WorkspaceLayoutItem } from "@ext/workspace/WorkspaceConfig";
import { WorkspaceView } from "@ext/workspace/WorkspaceConfig";
import HomeWidgetDocuments from "@ext/workspace/widgets/HomeWidgetDocuments";
import { ContentLanguage, resolveLanguage } from "../../extensions/localization/core/model/Language";
import type MarkdownParser from "../../extensions/markdown/core/Parser/Parser";
import type ParserContextFactory from "../../extensions/markdown/core/Parser/ParserContext/ParserContextFactory";
import type Navigation from "../../extensions/navigation/catalog/main/logic/Navigation";
import type { CatalogLink, ItemLink, TitledLink } from "../../extensions/navigation/NavigationLinks";
import type UserInfo from "../../extensions/security/logic/User/UserInfo";
import type Context from "../Context/Context";
import Path from "../FileProvider/Path/Path";
import type { Article, Content } from "../FileStructue/Article/Article";
import { articleErrorCode } from "../FileStructue/Article/ArticleError";
import FrontmatterError from "../FileStructue/Article/FrontmatterError";
import parseContent from "../FileStructue/Article/parseContent";
import type { ArticleFilter, Catalog, ItemFilter } from "../FileStructue/Catalog/Catalog";
import type { ReadonlyCatalog } from "../FileStructue/Catalog/ReadonlyCatalog";
import mergeAvailableCatalogs from "./mergeAvailableCatalogs";
import type {
	ArticleDiffData,
	ArticlePageData,
	ArticlePageDataWithContent,
	ArticlePageOptions,
	EditArticlePageData,
	MarkdownArticlePageData,
	ReadonlyArticlePageData,
} from "./types/ArticlePage";

export type ClientCatalogProps = {
	name: string;
	/** Workspace-relative folder of the catalog; it may lie below the workspace root and differ from `name`. */
	basePath: string | null;
	behavior: ClientCatalogBehavior;
	title: string;
	docroot: string;
	repositoryName: string;
	repositoryError: Error;
	contactEmail: string;
	language: ContentLanguage;
	supportedLanguages: ContentLanguage[];
	properties?: Property[];
	sourceName: string;
	userInfo: UserInfo;
	link: CatalogLink;
	relatedLinks?: TitledLink[];
	versions?: string[];
	resolvedVersions?: RefInfo[];
	resolvedVersion?: RefInfo;
	currentBranch?: string | null;
	syntax?: Syntax;
	notFound: boolean;
	resolvedView?: CatalogView;
	filterProperty?: PropertyID;
	logo?: string;
	logo_dark?: string;
	lfs?: AutoLfsProps;
	portal?: PortalProps;
	hasViews?: boolean;
};

export type ClientArticleProps = {
	logicPath: string;
	pathname: string;
	/** The portal can serve its first article at the catalog root without changing the browser URL. */
	requestedPath?: string;
	fileName: string;
	ref: ClientItemRef;
	title: string;
	description: string;
	errorCode: number;
	welcome?: boolean;
	status?: FileStatus;
	properties?: PropertyValue[];
	template?: string;
	templateProperties?: Property[];
	fields?: TemplateField[];
	questions?: Record<string, StoredQuestion>;
	quiz?: QuizSettings;
	searchPhrases?: string[];
	aliases?: (string | { path: string; moved?: string })[];
	expanded?: boolean;
	aliasedFrom?: string;
};

export type ClientItemRef = {
	path: string;
	storageId: string;
};

export type Section = {
	title: string;
	href: string;
	catalogLinks: CatalogLink[];
	icon?: string;
	view?: WorkspaceView;
	description?: string;
	sections?: Sections;
	layoutItems?: WorkspaceLayoutItem[];
};

export type Sections = Record<string, Section>;

export type HomePageBreadcrumb = {
	title: string;
	href: string;
};

export type HomePageData = {
	catalogsLinks: CatalogLink[];
	views: Record<HomePageView, HomePageViewData>;
	rootSections?: Record<HomePageView, Section>;
	hasPersonalOverride: boolean;
};

export type HomePageView = "global" | "personal";

export type HomePageViewData = {
	section: Section;
	breadcrumb: HomePageBreadcrumb[];
	group?: string;
};

export type LanguageAlternate = {
	hreflang: ContentLanguage | "x-default";
	pathname: string;
};

export type OpenGraphData = {
	title: string;
	description: string;
	pathname: string;
	alternates: LanguageAlternate[];
};

export default class SitePresenter {
	private _filters: ItemFilter[];
	private _events = createEventEmitter<SitePresenterEvents>();

	constructor(
		private _nav: Navigation,
		private _workspace: Workspace,
		private _parser: MarkdownParser,
		private _parserContextFactory: ParserContextFactory,
		private _grp: GitRepositoryProvider,
		private _customArticlePresenter: CustomArticlePresenter,
		private _context: Context,
		private _isReadOnly: boolean,
	) {
		new SitePresenterEventHandlers(this).mount();
		new NavigationEventHandlers(this._nav, this._context, this._customArticlePresenter).mount();
		this._filters = new RuleProvider(this._context, this._nav, this._customArticlePresenter).getItemFilters();

		this._nav.events.on("before-build-nav-tree", async ({ catalog }) => {
			await this._parseUntitledItems(catalog);
		});
	}

	get events() {
		return this._events;
	}

	async getHomePageData(
		workspace: WorkspaceConfig,
		path?: string,
		available?: AvailableCatalog[],
	): Promise<HomePageData> {
		const pathSections = homeSections.getHomePathSections(path);
		const layout = resolveWorkspaceLayout(workspace);
		const hasPersonalOverride = layout.personal !== undefined;
		const isManagedWorkspace = Boolean(workspace.enterprise?.gesUrl || workspace.enterpriseCloud?.url);
		const documents = new HomeWidgetDocuments(
			this._workspace.getAssets().widgets,
			this._parserContextFactory,
			convertContentToUiLanguage(this._context.contentLanguage),
		);
		const globalItems = await documents.withDocuments(layout.items);
		const personalItems = await documents.withDocuments(
			isManagedWorkspace
				? resolvePersonalLayout(layout.items, layout.personal?.items)
				: (layout.personal?.items ?? layout.items),
		);

		const catalogs = this._workspace.getAllCatalogs();
		const lastVisited = new LastVisited(this._context, workspace.name);
		lastVisited.retain(Array.from(catalogs.keys()));

		const localLinks = await this._nav.getCatalogsLink(
			Array.from(catalogs.values()),
			lastVisited,
			(c) =>
				!c.props.language ||
				!this._context.contentLanguage ||
				c.props.language === this._context.contentLanguage,
		);
		const catalogsLinks = sortCatalogLinks(mergeAvailableCatalogs(localLinks, available));
		const global = this._getSection(catalogsLinks, globalItems, [...pathSections]);
		const personal = this._getSection(catalogsLinks, personalItems, [...pathSections]);
		return {
			catalogsLinks,
			hasPersonalOverride,
			views: {
				global: { ...global, group: global.group ?? null },
				personal: { ...personal, group: personal.group ?? null },
			},
			...(pathSections.length
				? {
						rootSections: {
							global: this._getSection(catalogsLinks, globalItems, []).section,
							personal: this._getSection(catalogsLinks, personalItems, []).section,
						},
					}
				: {}),
		};
	}

	async getArticlePageData(
		article: Article,
		catalog: ReadonlyCatalog,
		options?: ArticlePageOptions & { scopedCatalog?: ReadonlyCatalog },
	): Promise<ArticlePageData> {
		const isItemReadOnly = !!catalog && isReadOnlyItem(catalog, article);
		const isEditor = isEditorInstance();
		// Only the editor has a markdown mode, and a read-only item has none; it still shows a broken article's body.
		const showsMarkdown = options?.mode === "markdown" && isEditor && !isItemReadOnly;
		let parsed: Content | undefined;
		if (!showsMarkdown) {
			parsed = await parseContent(article, catalog, this._context, this._parser, this._parserContextFactory);
			// Nothing about the article is known, so a page built on it would read as an empty article.
			const { error } = article;
			if (error?.type === "frontmatter") {
				// Read again only to fail: the page shows the lines around the break, and the article holds
				// the body alone.
				const { line } = error;
				const content = line
					? (await this._workspace.getFileProvider().read(article.ref.path)).toString()
					: undefined;
				throw new FrontmatterError(article.ref.path, error.message, { line, content });
			}
		}

		const articleProps = await this.serializeArticleProps(article, await catalog?.getPathname(article), catalog);
		const isReadOnly = this._isReadOnly || !!articleProps.errorCode || isItemReadOnly;

		let categoryIsExists = true;
		if (article.type === ItemType.category) {
			categoryIsExists = await this._workspace.getFileProvider().exists(article.ref.path);
		}

		const diff: ArticleDiffData =
			options?.diff && isEditor && categoryIsExists
				? await this.getDiffArticlePage(article, catalog, options)
				: null;

		// Every stand-in comes from `CustomArticlePresenter`, so its reason is carried out here.
		const pageError = article instanceof StandInArticle ? article.pageError : undefined;

		if (showsMarkdown) {
			return { ...(await this._getMarkdownArticlePage(article, catalog)), pageError, diff };
		}

		if (isReadOnly) {
			return { ...(await this._getReadonlyArticlePage(article, catalog, parsed)), pageError, diff };
		}

		return { ...(await this._getEditArticlePage(article, catalog, parsed)), pageError, diff };
	}

	async getArticlePageDataByPath(path: string[], options?: ArticlePageOptions): Promise<ArticlePageData> {
		const data = await this.getArticleByPathOfCatalog(path);
		if (!data.catalog) return null;
		if (!data.article) {
			if (options?.diff) return null;
			data.article = catalogHasItems(data.catalog, this._context.contentLanguage || data.catalog.props.language)
				? this._customArticlePresenter.getArticle("Article404", { path: path.join("/") })
				: this._customArticlePresenter.getArticle("welcome");
		}
		const pageData = await this.getArticlePageData(data.article, data.catalog, options);
		if (pageData && data.aliasedFrom) pageData.articleProps.aliasedFrom = data.aliasedFrom;
		return pageData;
	}

	async getCatalogNav(catalog: ReadonlyCatalog, currentItemPath: string): Promise<ItemLink[]> {
		return (await this._nav.getCatalogNav(catalog, currentItemPath)) ?? [];
	}

	getFilters(): ArticleFilter[] {
		return this._filters;
	}

	async getOpenGraphData(article: Article, catalog?: ReadonlyCatalog): Promise<OpenGraphData> {
		if (getExecutingEnvironment() !== "docportal") return null;

		if (!article) return null;
		const cached = article.isParseStale() ? null : await article.parsedContent.read();
		const parsed =
			cached ?? (await parseContent(article, catalog, this._context, this._parser, this._parserContextFactory));

		const pathname = (await catalog?.getPathname(article))?.toString() ?? article?.logicPath ?? "";
		return {
			pathname,
			title: article.props.title ?? "",
			description: article.props.description || extractDescriptionFromTree(parsed?.tree),
			alternates: catalog ? await this._getLanguageAlternates(article, catalog) : [],
		};
	}

	private async _getLanguageAlternates(article: Article, catalog: ReadonlyCatalog): Promise<LanguageAlternate[]> {
		// The reader's language rule hides every other language; a version counts when the sitemap would list it.
		const filters = [new HiddenRules().getItemFilter(), new SecurityRules(this._context.user).getItemFilter()];
		const versions = findLanguageVersions(catalog, article, filters);
		if (versions.length < 2) return [];

		const alternates: LanguageAlternate[] = await Promise.all(
			versions.map(async (version) => ({
				hreflang: version.language,
				pathname: await catalog.getPathname(version.article),
			})),
		);
		const main = alternates.find(({ hreflang }) => hreflang === catalog.props.language);
		return main ? [...alternates, { hreflang: "x-default", pathname: main.pathname }] : alternates;
	}

	async parseAllItems(catalog: ReadonlyCatalog): Promise<ReadonlyCatalog> {
		for (const article of catalog.getContentItems()) await this.parseIfParsable(catalog, article);
		return catalog;
	}

	/** An article the parser refuses is left without a parse, as a reader would find it. */
	async parseIfParsable(catalog: ReadonlyCatalog, article: Article): Promise<void> {
		try {
			await parseContent(article, catalog, this._context, this._parser, this._parserContextFactory);
		} catch {
			// logger.logError(e);
		}
	}

	async serializeArticleProps(
		article: Article,
		pathname: string,
		catalog?: ReadonlyCatalog,
	): Promise<ClientArticleProps> {
		let storedQuestions: Record<string, StoredQuestion> = null;
		if (this._isReadOnly) {
			const tree = await article.parsedContent.read((p) => p?.tree);
			storedQuestions = getStoredQuestionsByContent(tree);
		}

		return {
			pathname: pathname ?? null,
			logicPath: article.logicPath ?? null,
			fileName: article.getFileName(),
			ref: {
				path: article.ref.path.value,
				storageId: article.ref.storageId,
			},
			title: article.getTitle(),
			description: article.props.description ?? "",
			properties: article.props?.properties ?? [],
			errorCode: articleErrorCode(article.error),
			welcome: article.props.welcome ?? null,
			template: article.props.template ?? null,
			templateProperties:
				catalog && article.props.template
					? await getEmbeddedTemplateProperties(catalog, article.props.template)
					: [],
			fields: article.props.fields ?? [],
			questions: storedQuestions,
			expanded: article.props.expanded ?? true,
			quiz: article.props.quiz ?? null,
			searchPhrases: article.props.searchPhrases ?? [],
			// a translation has no aliases of its own — it shows (and edits) those of its main-language twin
			aliases: catalog?.aliases.listFor(article) ?? article.props.aliases ?? [],
		};
	}

	/** `requestedName` titles a catalog that is not there by the name the address asked for. */
	async serializeCatalogProps(catalog: ReadonlyCatalog, requestedName?: string): Promise<ClientCatalogProps> {
		if (!catalog) {
			return {
				notFound: true,
				relatedLinks: null,
				link: null,
				contactEmail: null,
				name: null,
				basePath: null,
				behavior: toClientCatalogBehavior({}),
				title: requestedName ?? "",
				repositoryName: null,
				repositoryError: null,
				sourceName: null,
				userInfo: null,
				language: ContentLanguage[resolveLanguage()],
				supportedLanguages: [ContentLanguage[resolveLanguage()]],
				properties: [],
				docroot: "",
				hasViews: false,
			};
		}

		const sourceName = (await catalog.repo?.storage?.getSourceName()) ?? null;
		let sourceUserInfo = null;
		try {
			sourceUserInfo = this._grp.getSourceUserInfo(this._context, sourceName);
		} catch {}

		const workspaceConfig = await this._workspace.config();
		const link = await this._nav.getCatalogLink(catalog, new LastVisited(this._context, workspaceConfig.name));
		const syntax = catalog.props.syntax;

		const hasViews = (await catalog.customProviders.viewProvider.getViews(0, 1)).length > 0;

		return {
			notFound: false,
			link,
			relatedLinks: await this._nav.getRelatedLinks(catalog),
			contactEmail: catalog.props.contactEmail ?? null,
			name: catalog.name ?? null,
			basePath: catalog.basePath.value,
			behavior: toClientCatalogBehavior(catalog.behavior),
			title: catalog.props.title ?? "",
			language: catalog.props.language,
			properties: getAllCatalogProperties(catalog) ?? [],
			repositoryName: catalog.name,
			repositoryError: getBuildRepositoryError(catalog),
			sourceName,
			userInfo: sourceUserInfo,
			docroot: catalog.getRelativeRootCategoryPath()?.value,
			supportedLanguages: Array.from(catalog.props.supportedLanguages || []),
			versions: catalog.props.versions ?? null,
			filterProperty: catalog.props.filterProperty ?? null,
			resolvedVersion: catalog.props.resolvedVersion ?? null,
			resolvedView: catalog.props.resolvedView ?? null,
			resolvedVersions: catalog.props.resolvedVersions ?? null,
			currentBranch: await getPageBranchName(catalog),
			syntax: syntax?.toUpperCase() === Syntax.xml ? Syntax.xml : (syntax ?? null),
			logo: catalog.props.logo ?? null,
			logo_dark: catalog.props.logo_dark ?? null,
			lfs: catalog.props.lfs ?? null,
			portal: this._portalPropsOf(catalog) ?? null,
			hasViews,
		};
	}

	private _portalPropsOf(catalog: ReadonlyCatalog) {
		if (!catalog.props.resolvedVersion) return catalog.props.portal;
		return basePortalProps(this._workspace.getAllCatalogs(), catalog.name);
	}

	async getArticleByPathOfCatalog(
		path: string[],
		filters = this._filters,
	): Promise<{ article: Article; catalog: ContextualCatalog; aliasedFrom?: string }> {
		const catalog = await this._workspace.getCatalog(path[0], this._context);
		if (!catalog) return { article: null, catalog: null };
		return this.getArticleOfCatalog(catalog, path, filters);
	}

	/**
	 * The article at `path` inside the given catalog, without looking the catalog up by `path[0]`. A
	 * static build renders version catalogs that carry the same name as the workspace's own one, and a
	 * name lookup would answer with the workspace catalog's article.
	 */
	getArticleOfCatalog(
		catalog: ContextualCatalog,
		path: string[],
		filters = this._filters,
	): { article: Article; catalog: ContextualCatalog; aliasedFrom?: string } {
		const itemLogicPath = Path.join(...path);
		const root =
			resolveRootCategory(catalog, catalog.props, this._context.contentLanguage || catalog.props.language) ??
			catalog.getRootCategory();

		const viewFilter = new CatalogViewRules(catalog).getItemFilter();
		const finalFilters = !root.parent
			? [(i) => !isLanguageCategory(catalog, i), ...filters, viewFilter]
			: [...filters, viewFilter];
		let article = catalog.findArticle(itemLogicPath, finalFilters, root);

		// Some callers only know the item's file path (articleProps.ref.path, e.g.
		// "notes/keep.md") — ArticleUpdaterService and every refresh flow built on it.
		// Logic paths never carry an extension, so fall back to an item-path lookup.
		if (!article) {
			const byItemPath = catalog.findItemByItemPath<Article>(catalog.getItemRefPath(new Path(path.slice(1))));
			if (byItemPath && finalFilters.every((f) => f(byItemPath, catalog))) article = byItemPath;
		}

		let aliasedFrom: string;
		if (!article) {
			const byAlias = catalog.aliases.findArticle(itemLogicPath, finalFilters, root);
			if (byAlias) {
				addEvent("alias-resolved", Level.Internal, { from: itemLogicPath, to: byAlias.logicPath });
				article = byAlias;
				aliasedFrom = itemLogicPath;
			}
		}

		// ! Hack, because we need to 😢
		// ? Checks if the found category is a language category, then redirects user to first child, or to any other first in route
		if (isLanguageCategory(catalog, article)) {
			if (this._context.contentLanguage || catalog.props.language !== this._context.contentLanguage)
				article = (article as Category).items[0] as Article;
			else article = catalog.getRootCategory().items.find((i) => !isLanguageCategory(catalog, i)) as Article;
		}

		return { article, catalog, aliasedFrom };
	}

	async getDiffArticlePage(
		article: Article,
		catalog: ReadonlyCatalog,
		options?: { scope?: string; oldScope?: string; scopedCatalog?: ReadonlyCatalog },
	): Promise<ArticleDiffData> {
		const scopedCatalog = options?.scopedCatalog ?? catalog;
		const isDeleted = !!options?.scopedCatalog;

		if (isDeleted) {
			await parseContent(article, scopedCatalog, this._context, this._parser, this._parserContextFactory);
		}

		const pathname = await catalog?.getPathname(article);
		const logicPath = article.logicPath;

		const sideBarData = await getArticleDiffSideBarData({
			article,
			catalog,
			scopedCatalog,
			isDeleted,
			pathname,
			logicPath,
			scope: options?.scope,
			oldScope: options?.oldScope,
		});
		if (!sideBarData) return;

		const scope: TreeReadScope = GitTreeScopeParser.parse(options?.scope) ?? null;
		const oldScope: TreeReadScope = GitTreeScopeParser.parse(options?.oldScope) ?? (scope ? null : "HEAD");

		return { sideBarData, scope, oldScope };
	}

	getRedirectOnDelete(catalog: Catalog, articlePath: Path) {
		const item = catalog.findItemByItemPath(articlePath);
		return catalog.getPathname(item.parent);
	}

	private async _parseUntitledItems(catalog: ReadonlyCatalog) {
		await traced(
			`${this.constructor.name}._parseUntitledItems`,
			{ level: Level.Internal, args: [catalog.name] },
			async () => {
				const untitled = catalog.getContentItems().filter((a) => !a.props.title);
				addEvent("untitled-items", Level.Full, { count: untitled.length });
				await untitled.forEachAsync(async (article) => {
					try {
						await parseContent(article, catalog, this._context, this._parser, this._parserContextFactory);
					} catch {}
				});
			},
		);
	}

	private _getSection(
		catalogLinks: CatalogLink[],
		items: WorkspaceLayoutItem[],
		pathSections: string[],
	): {
		section: Section;
		breadcrumb: HomePageBreadcrumb[];
		group?: string;
	} {
		const mainSection = homeSections.buildHomeLayout(catalogLinks, items);

		const targetSection = homeSections.findSection(pathSections, mainSection);
		if (pathSections.length !== 1 || targetSection.section.view !== WorkspaceView.section) return targetSection;

		const group = pathSections.pop();
		return { ...homeSections.findSection(pathSections, mainSection), group };
	}

	private async _getReadonlyArticlePage(
		article: Article,
		catalog: ReadonlyCatalog,
		parsed: Content | undefined,
	): Promise<ReadonlyArticlePageData> {
		const tree = (parsed ?? (await article.parsedContent.read()))?.tree;
		const content = tree ? tree : null;
		const data = (await this._getArticleData(article, catalog, "read", content)) as ReadonlyArticlePageData;
		const articleProps = data.articleProps.questions
			? { ...data.articleProps, questions: getStoredQuestionsByContent(data.content) }
			: data.articleProps;

		return { ...data, articleProps, mode: "read", openGraphData: await this.getOpenGraphData(article, catalog) };
	}

	/**
	 * Markdown mode shows the body alone. An article whose frontmatter never parsed gets the whole
	 * file instead — hiding the broken part would leave nothing to fix — and `isWholeFile` says to write it back as one.
	 */
	private async _getMarkdownArticlePage(
		article: Article,
		catalog: ReadonlyCatalog,
	): Promise<MarkdownArticlePageData> {
		// Read first: a file broken after the scan is known to be unreadable only once it is read.
		const body = await article.getContent();
		const error = article.error;
		const isWholeFile = error?.type === "frontmatter";
		const content = isWholeFile
			? (await this._workspace.getFileProvider().read(article.ref.path)).toString()
			: body;

		const data = (await this._getArticleData(article, catalog, "markdown", content)) as MarkdownArticlePageData;
		// Showing the whole file the gutter already agrees; showing the body it needs the offset.
		const bodyStartLine = isWholeFile ? 1 : article.bodyStartLine;

		return { ...data, ...(isWholeFile && { isWholeFile, frontmatterErrorLine: error.line }), bodyStartLine };
	}

	private async _getEditArticlePage(
		article: Article,
		catalog: ReadonlyCatalog,
		parsed: Content | undefined,
	): Promise<EditArticlePageData> {
		const tree = (parsed ?? (await article.parsedContent.read()))?.tree;
		const content = JSON.stringify(getArticleWithTitle(article.props.title, tree));

		return (await this._getArticleData(article, catalog, "edit", content)) as EditArticlePageData;
	}

	private async _getBaseData(article: Article, catalog: ReadonlyCatalog) {
		const itemLinks = catalog ? await this._nav.getCatalogNav(catalog, article.ref.path.value) : [];
		const articleProps = await this.serializeArticleProps(article, await catalog?.getPathname(article), catalog);
		const pageError = article instanceof StandInArticle ? article.pageError : undefined;
		const requestedName = pageError?.kind === "catalog-not-found" ? pageError.path : undefined;
		const catalogProps = await this.serializeCatalogProps(catalog, requestedName);
		const rootRef = catalog ? await this._nav.getRootItemLink(catalog) : null;

		return { itemLinks, articleProps, catalogProps, rootRef };
	}

	private async _getArticleData<T extends ArticlePageDataWithContent>(
		article: Article,
		catalog: ReadonlyCatalog,
		mode: T["mode"],
		content: T["content"],
	): Promise<T> {
		const mutable: { content: unknown } = { content };
		const context = { getCatalog: () => catalog };
		await this._events.emit("before-return-content", { mutable, article, context, mode });
		return { ...(await this._getBaseData(article, catalog)), content: mutable.content, mode } as T;
	}
}
