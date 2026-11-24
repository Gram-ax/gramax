import { type AppConfig, getConfig } from "@app/config/AppConfig";
import resolveBackendModule from "@app/resolveModule/backend";
import { getExecutingEnvironment } from "@app/resolveModule/env";
import type Application from "@app/types/Application";
import type DiskFileProvider from "@core/FileProvider/DiskFileProvider/DiskFileProvider";
import Path from "@core/FileProvider/Path/Path";
import type { Catalog } from "@core/FileStructue/Catalog/Catalog";
import { resolveHtmlLang } from "@core-ui/getPageLanguage";
import { joinTitles } from "@core-ui/getPageTitle";
import { unsavedBuiltCatalogs } from "@ext/serach/modulith/BuiltCatalogs";
import { createModulithFileProviders, createModulithService } from "@ext/serach/modulith/createModulithService";
import { RemoteModulithSearchClient } from "@ext/serach/modulith/search/RemoteModulithSearchClient";
import type { LfsPointerPuller } from "@ext/static/logic/LfsPointerPuller";
import { getRawEnabledFeatures } from "@ext/toggleFeatures/features";
import { encodeUrlPath } from "@ext/versioning/encodeUrlPath";
import assert from "assert";
import crypto from "crypto-js";
import { dirname } from "path";
import type { HtmlData } from "./ArticleTypes";
import CliUserError from "./CliUserError";
import { logStep, logStepWithErrorSuppression, logStepWithProgress } from "./cli/utils/logger";
import {
	type DirectoryInfoBasic,
	type FileInfoBasic,
	InitialDataKeys,
	type StaticConfig,
} from "./initialDataUtils/types";
import renderDescriptionMetaTag from "./renderDescriptionMetaTag";
import StaticContentCopier, {
	type CopyTemplatesFunction,
	type StaticFileProvider,
	type StaticVideoFiles,
} from "./StaticContentCopier";
import StaticRenderer, { STATIC_WORKSPACE_PATH } from "./StaticRenderer";
import generateStaticSeo from "./StaticSeoGenerator";

const htmlTags = {
	lang: "<!--html-lang-->",
	base: "<!--base-tag-->",
	title: "<!--title-content-->",
	description: "<!--description-content-->",
	config: "<!--app-config-->",
	fs: "<!--data.js-->",
	data: "<!--app-data-->",
	body: "<!--app-body-->",
	styles: "<!--app-styles-->",
};

const CUSTOM_STYLE_FILENAME = "styles.css";
const CUSTOM_STYLE_LINK_ID = "custom-style-link";

const isWeb = getExecutingEnvironment() === "web";

/**
 * Where a site sits in the build and what it calls its catalog. The catalog the builder gets may be
 * a version (`docs~release-1.0`, see CatalogVersionResolver): that scoped name is a handle for the
 * workspace only. The site is written as `<prefix>/<name>` and knows the catalog by `name` alone --
 * every path in its page data and its directory tree starts with it, as in the unversioned site.
 */
export interface StaticSite {
	name: string;
	/** Relative to the root of the build: empty for the unversioned site, `versions/<ref>` for a version. */
	prefix: Path;
}

interface StaticSiteGenerationOptions {
	baseUrl?: string;
	customStyles?: string;
	aiPublicToken?: string;
	copyTemplate?: {
		copyWordTemplatesFunction?: CopyTemplatesFunction;
		copyPdfTemplatesFunction?: CopyTemplatesFunction;
	};
	/** Defaults to the catalog's own name at the root of the build. */
	site?: StaticSite;
	/** The version switch leads to sites written next to this one, so only a build that writes them offers it. */
	advertiseVersions?: boolean;
}

interface StaticSiteBuilderParams {
	fp: StaticFileProvider;
	app: Application;
	html: string;
	getCache: {
		fp?: () => { cacheFileProvider: DiskFileProvider; articleStorageFileProvider: DiskFileProvider };
		tree: () => DirectoryInfoBasic | Promise<DirectoryInfoBasic>;
	};
	videos: StaticVideoFiles;
	/** Without it an LFS file whose object is not on the machine is copied as its pointer. */
	lfs?: LfsPointerPuller;
}

class StaticSiteBuilder {
	constructor(private _params: StaticSiteBuilderParams) {}
	static readonly readonlyDir = "../bundle";
	/** Directory under the root of the build that holds the version sites of a `--versions` build. */
	static readonly versionsDir = "versions";

	private _generateHash(content: string): string {
		return crypto.MD5(content).toString().substring(0, 8);
	}

	async generate(catalog: Catalog, targetDir: Path, options: StaticSiteGenerationOptions) {
		const { copyTemplate, customStyles, baseUrl, aiPublicToken, advertiseVersions } = options;
		const site = options.site ?? { name: catalog.name, prefix: Path.empty };
		const siteRoot = targetDir.join(site.prefix);
		const sitePath = site.prefix.join(new Path(site.name));

		const { fp, app, videos, lfs } = this._params;
		const directoryCopier = new StaticContentCopier(fp, app, videos, lfs);
		const { zipFilename } = await logStepWithErrorSuppression("Copying directory", () =>
			directoryCopier.copyCatalog(catalog, siteRoot, site.name),
		);
		const { directoryTree, wordTemplates, pdfTemplates } = await directoryCopier.copyWordTemplates(copyTemplate);

		const aiConfig = this._getStaticPortalAiConfig(aiPublicToken);

		const rendered = await logStepWithErrorSuppression("Rendering HTML pages", () =>
			new StaticRenderer(this._params.app, {
				wordTemplates,
				pdfTemplates,
				aiEnabled: aiConfig.enabled,
				advertiseVersions,
			}).render(catalog, site),
		);

		const searchDirectoryTree = await logStepWithProgress("Building search index", (onProgress) =>
			this._createSearchIndexes(catalog, targetDir.join(sitePath), aiConfig.enabled, onProgress),
		);
		const catalogDirectory = directoryTree.children.find((v) => v.name === site.name) as DirectoryInfoBasic;
		assert(catalogDirectory, "not found catalog directory in directory tree");

		catalogDirectory.children.push(searchDirectoryTree);

		if (customStyles) {
			await this._params.fp.write(targetDir.join(sitePath, new Path(CUSTOM_STYLE_FILENAME)), customStyles);
			// The tag holds a URL, so the version prefix goes in encoded -- the same form
			// `_writingRenderedHtmlFiles` writes; the directory on disk keeps the raw ref name.
			const siteUrlPath = new Path(encodeUrlPath(site.prefix.value)).join(new Path(site.name));
			const customStyleLinkTag = this._createCustomStyleLinkTag(siteUrlPath);
			this._params.html = this._params.html.replace(htmlTags.styles, `${customStyleLinkTag}\n${htmlTags.styles}`);
		}

		const dataJsContent = `window.${InitialDataKeys.DIRECTORY} = ${this._stringifyDataSafely(directoryTree)};`;

		const dataJsHash = this._generateHash(dataJsContent);
		const dataJsFilename = `data.${dataJsHash}.js`;

		await this._params.fp.write(targetDir.join(sitePath, new Path(dataJsFilename)), dataJsContent);

		await logStep("Writing rendered HTML files", () =>
			this._writingRenderedHtmlFiles(rendered, targetDir, site, dataJsFilename, zipFilename, aiConfig),
		);

		// The files land at the root of the build and describe the unversioned site: every version
		// used to write them there too, only for the unversioned site, built last, to overwrite them.
		if (baseUrl && !site.prefix.value)
			await logStep("Creating sitemap.xml & robots.txt", () => this._writeSEOFiles(baseUrl, catalog, targetDir));
	}

	private _createSearchIndexes = async (
		catalog: Catalog,
		siteDir: Path,
		aiEnabled: boolean,
		onProgress?: (progress: number) => void,
	) => {
		const { cacheFileProvider, articleStorageFileProvider } =
			this._params.getCache.fp?.() ?? createModulithFileProviders(siteDir);
		const client = await resolveBackendModule("getModulithSearchClient")({
			cacheFileProvider,
			articleStorageFileProvider,
		});

		const modulithService = await createModulithService({
			parser: this._params.app.parser,
			parserContextFactory: this._params.app.parserContextFactory,
			wm: this._params.app.wm,
			resourceParseClient: undefined,
			localClient: client,
			builtCatalogsStorage: unsavedBuiltCatalogs,
			parseCacheStorage: undefined,
			remoteClient: await this._createRemoteSearchClient(aiEnabled),
			tablesManager: this._params.app.tablesManager,
			resourceSearchEnabled: this._params.app.conf.search.resourceSearchEnabled,
			failOnRemoteError: aiEnabled,
		});

		await modulithService.updateCatalog(catalog.name, STATIC_WORKSPACE_PATH, onProgress);
		await modulithService.terminate();

		const tree = await this._params.getCache.tree();
		return tree;
	};

	private async _createRemoteSearchClient(aiEnabled: boolean): Promise<RemoteModulithSearchClient | undefined> {
		if (!aiEnabled) return undefined;
		const { portalAi } = getConfig();
		const { client, serverAvailable, authAvailable } = await RemoteModulithSearchClient.create({
			apiUrl: portalAi.apiUrl,
			apiKey: portalAi.token,
			collectionName: portalAi.instanceName,
		});

		if (!serverAvailable || !authAvailable)
			throw new CliUserError(`AI server ${portalAi.apiUrl} is unavailable or the token is invalid`);

		return client;
	}

	private _writingRenderedHtmlFiles = async (
		htmlDatas: HtmlData[],
		targetDir: Path,
		site: StaticSite,
		dataJsFilename: string,
		zipFilename: string,
		aiConfig?: AppConfig["portalAi"],
	) => {
		const urlPrefix = encodeUrlPath(site.prefix.value);
		const siteUrlPath = new Path(urlPrefix).join(new Path(site.name));
		// Absent from the unversioned site rather than empty, so a build without `--versions` writes
		// what it always wrote; the runtime reads a missing key as no prefix.
		const versionPrefixTag = site.prefix.value
			? `\n<script>window.${InitialDataKeys.VERSION_PREFIX} = ${this._stringifyDataSafely(urlPrefix)};</script>`
			: "";
		const config = getConfig();
		config.isProduction = true;
		config.isReadOnly = true;

		const staticConfig: StaticConfig = {
			...config,
			versioning: { enabled: false },
			features: getRawEnabledFeatures(),
			portalAi: aiConfig,
		};

		const templateHtml = this._params.html
			.replace(
				htmlTags.config,
				`window.${InitialDataKeys.CONFIG} = ${this._stringifyDataSafely(staticConfig) ?? "{}"}`,
			)
			.replace(
				htmlTags.fs,
				`<script src="${siteUrlPath.value}/${dataJsFilename}"></script>\n` +
					`<script>window.${InitialDataKeys.ZIP_FILENAME} = "${zipFilename}";</script>` +
					versionPrefixTag,
			);

		const generateHtmlFile = async (htmlData: HtmlData) => {
			const is404Html = htmlData.initialData.data?.articlePageData?.articleProps?.errorCode === 404;
			const dataKey = `window.${InitialDataKeys.DATA} = `;
			const initialData = this._escapeDollars(this._stringifyDataSafely(htmlData.initialData) ?? "{}");

			const getLogicPath = () => {
				const get404Path = () => {
					if (isWeb) return [htmlData.logicPath, "404.html"];
					return [htmlData.logicPath.substring(site.name.length), "404.html"];
				};

				if (is404Html) return new Path(get404Path());
				return new Path(htmlData.logicPath).join(new Path("index.html"));
			};

			// From the root of the build, so `<base>` below reaches the assets every site shares.
			const logicPath = site.prefix.join(getLogicPath());

			const calculatedBasePath = is404Html ? "/" : logicPath.getRelativePath(new Path("."));
			const title = joinTitles(
				htmlData.initialData.data.articlePageData.articleProps.title,
				htmlData.initialData.data.catalogProps.title,
			);

			const html = StaticSiteBuilder.buildArticleHtml(templateHtml, {
				base: String(calculatedBasePath),
				title,
				description: htmlData.initialData.data.articlePageData.articleProps.description,
				data: dataKey + initialData,
				body: htmlData.htmlContent.body ?? "",
				styles: htmlData.htmlContent.styles ?? "",
				// ctx.contentLanguage is filled only for multi-language catalogs;
				// a single-language catalog carries its language in catalogProps
				// (same fallback idiom as parseContent / SitePresenter).
				contentLanguage:
					htmlData.initialData.context?.language?.content || htmlData.initialData.data.catalogProps?.language,
			});

			const filePath = targetDir.join(logicPath);
			await this._params.fp.mkdir(new Path(dirname(filePath.value)));
			await this._params.fp.write(filePath, html);
		};

		// The root of the build opens the unversioned site.
		if (!isWeb && !site.prefix.value)
			await this._params.fp.write(targetDir.join(new Path("index.html")), this._getRedirectHTML(site.name));

		for (const htmlData of htmlDatas) await generateHtmlFile(htmlData);
	};

	private async _writeSEOFiles(baseUrl: string, catalog: Catalog, targetDir: Path) {
		const sanitizeBaseUrl = baseUrl.trim().replace(/\/+$/, "");
		const workspace = this._params.app.wm.current();
		const SEOFiles = await generateStaticSeo(sanitizeBaseUrl, catalog, workspace);
		await SEOFiles.mapAsync(async ({ content, name }) => {
			await this._params.fp.write(targetDir.join(new Path(isWeb ? [catalog.name, name] : name)), content);
		});
	}

	private _getStaticPortalAiConfig(aiPublicToken?: string): AppConfig["portalAi"] {
		const { portalAi } = getConfig();
		const enabled = portalAi.enabled && Boolean(aiPublicToken);

		return {
			enabled,
			apiUrl: enabled ? portalAi.apiUrl : "",
			instanceName: enabled ? portalAi.instanceName : "",
			token: enabled ? aiPublicToken : "",
		};
	}

	private _stringifyDataSafely(config: Parameters<JSON["stringify"]>[0]) {
		return JSON.stringify(config).replaceAll("<", "\\u003C");
	}

	private _escapeDollars(str: string) {
		return str.replaceAll("$$", "$$$$$$$$");
	}

	static buildArticleHtml(
		templateHtml: string,
		parts: {
			base: string;
			title: string;
			description?: string;
			data: string;
			body: string;
			styles: string;
			contentLanguage?: string;
		},
	): string {
		return templateHtml
			.replace(htmlTags.lang, resolveHtmlLang(parts.contentLanguage))
			.replace(htmlTags.base, `<base href="${parts.base}">`)
			.replace(htmlTags.title, parts.title)
			.replace(htmlTags.description, () => renderDescriptionMetaTag(parts.description))
			.replace(htmlTags.data, parts.data)
			.replace(htmlTags.body, parts.body)
			.replace(htmlTags.styles, parts.styles);
	}

	private _getRedirectHTML(catalogName: string) {
		return `<!doctype html>
	<html lang="ru">
	<head>
		<meta charset="UTF-8">
		<meta name="viewport" content="width=device-width, initial-scale=1.0">
		<title>${catalogName}</title>
		<meta http-equiv="refresh" content="0;url=./${catalogName}">
	</head>
	</html>`;
	}

	private _createCustomStyleLinkTag(siteUrlPath: Path) {
		return `<link id="${CUSTOM_STYLE_LINK_ID}" rel="stylesheet" crossorigin href="${siteUrlPath.value}/${CUSTOM_STYLE_FILENAME}">`;
	}

	static buildDirectoryTreeFromPaths(filePaths: string[]): DirectoryInfoBasic {
		const root: DirectoryInfoBasic = {
			name: "",
			type: "dir",
			children: [],
		};

		for (const filePath of filePaths) {
			const parts = filePath.split("/");
			let current = root;

			for (let i = 0; i < parts.length; i++) {
				const part = parts[i];
				const isLast = i === parts.length - 1;

				if (isLast) {
					const file: FileInfoBasic = {
						name: part,
						type: "file",
					};
					current.children.push(file);
				} else {
					let dir = current.children.find(
						(child) => child.type === "dir" && child.name === part,
					) as DirectoryInfoBasic;

					if (!dir) {
						dir = {
							name: part,
							type: "dir",
							children: [],
						};
						current.children.push(dir);
					}
					current = dir;
				}
			}
		}

		return root;
	}
}

export default StaticSiteBuilder;
