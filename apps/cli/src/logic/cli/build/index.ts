import { getConfig } from "@app/config/AppConfig";
import { STORAGE_DIR_NAME } from "@app/config/const";
import getApp from "@app/node/app";
import { hasNativeGit } from "@app/resolveModule/rustcall/cli";
import DiskFileProvider from "@core/FileProvider/DiskFileProvider/DiskFileProvider";
import Path from "@core/FileProvider/Path/Path";
import type { Catalog } from "@core/FileStructue/Catalog/Catalog";
import GitCommands from "@ext/git/core/GitCommands/GitCommands";
import type { RefInfo } from "@ext/git/core/GitCommands/model/GitCommandsModel";
import { setFeatureList } from "@ext/toggleFeatures/features";
import GitTreeFileProvider from "@ext/versioning/GitTreeFileProvider";
import { GitTreeScopeParser } from "@ext/versioning/GitTreeScopeParser";
import { basename, dirname, join, resolve } from "path";
import { fileURLToPath } from "url";
import ChalkLogger from "../../../utils/ChalkLogger";
import CliLfsPointerPuller from "../../CliLfsPointerPuller";
import CliUserError from "../../CliUserError";
import CliVideoFiles from "../../CliVideoFiles";
import dropStaticSrcOfMissingVideo from "../../dropStaticSrcOfMissingVideo";
import type { DirectoryInfoBasic } from "../../initialDataUtils/types";
import StaticSiteBuilder, { type StaticSite } from "../../StaticSiteBuilder";
import { check } from "../check";
import { loadConfig } from "../utils/config";
import { checkExistsPath, checkIsFile, setRootPath } from "../utils/paths";
import type { BuildOptions } from "./command";
import { copyPdfTemplatesInCli, copyWordTemplatesInCli } from "./copyTemplatesInCli";

const CONFIG_NAME = "gramax.config.yaml";

enum EnvVariables {
	LOGO_IMAGE_URL = "LOGO_IMAGE_URL",
	LOGO_LINK_URL = "LOGO_LINK_URL",
	YANDEX_METRIC_COUNTER = "YANDEX_METRIC_COUNTER",
	MATOMO_SITE_ID = "MATOMO_SITE_ID",
	MATOMO_URL = "MATOMO_URL",
	MATOMO_CONTAINER_URL = "MATOMO_CONTAINER_URL",
	FORCE_UI_LANG_SYNC = "FORCE_UI_LANG_SYNC",
	FEATURES = "FEATURES",
	AI_SERVER_URL = "AI_SERVER_URL",
	AI_INSTANCE_NAME = "AI_INSTANCE_NAME",
	AI_TOKEN = "AI_TOKEN",
	AI_PUBLIC_TOKEN = "AI_PUBLIC_TOKEN",
}

const secretEnvVariables = new Set<EnvVariables>([EnvVariables.AI_TOKEN, EnvVariables.AI_PUBLIC_TOKEN]);

const envVariableNames: Record<EnvVariables, string> = {
	[EnvVariables.LOGO_IMAGE_URL]: "Logo image URL",
	[EnvVariables.LOGO_LINK_URL]: "Logo link URL",
	[EnvVariables.YANDEX_METRIC_COUNTER]: "Yandex metric counter",
	[EnvVariables.MATOMO_SITE_ID]: "Matomo site ID",
	[EnvVariables.MATOMO_URL]: "Matomo URL",
	[EnvVariables.MATOMO_CONTAINER_URL]: "Matomo container URL",
	[EnvVariables.FORCE_UI_LANG_SYNC]: "Force ui lang sync",
	[EnvVariables.FEATURES]: "Features",
	[EnvVariables.AI_SERVER_URL]: "AI server URL",
	[EnvVariables.AI_INSTANCE_NAME]: "AI instance name",
	[EnvVariables.AI_TOKEN]: "AI token",
	[EnvVariables.AI_PUBLIC_TOKEN]: "AI public token",
};

type EnvValue = string | boolean | undefined;
type EnvEntry = [EnvVariables, EnvValue];

const setEnvVar = (key: EnvVariables, val: string | boolean) => {
	process.env[key] = typeof val === "boolean" ? String(val) : val;
};

const loadCustomStyles = async (cssPath: string | undefined, fp: DiskFileProvider): Promise<string | undefined> => {
	if (!cssPath) return;
	const resolvedPath = resolve(cssPath);
	await checkIsFile(resolvedPath);
	return await fp.read(new Path(resolvedPath));
};

const setEnv = async (fullPath: string, options: { forceUiLangSync: boolean; features: string }) => {
	const buildConfig = (await loadConfig(join(fullPath, CONFIG_NAME))).build;

	const envMapping: Record<EnvVariables, EnvValue> = {
		[EnvVariables.LOGO_IMAGE_URL]: buildConfig?.logo?.imageUrl,
		[EnvVariables.LOGO_LINK_URL]: buildConfig?.logo?.linkUrl,
		[EnvVariables.YANDEX_METRIC_COUNTER]: buildConfig?.metrics?.yandex?.metricCounter,
		[EnvVariables.MATOMO_SITE_ID]: buildConfig?.metrics?.matomo?.siteId,
		[EnvVariables.MATOMO_URL]: buildConfig?.metrics?.matomo?.matomoUrl,
		[EnvVariables.MATOMO_CONTAINER_URL]: buildConfig?.metrics?.matomo?.matomoContainerUrl,
		[EnvVariables.FORCE_UI_LANG_SYNC]: buildConfig?.forceUiLangSync,
		[EnvVariables.FEATURES]:
			typeof buildConfig?.features === "string" ? buildConfig?.features : buildConfig?.features?.join(","),
		[EnvVariables.AI_SERVER_URL]: buildConfig?.ai?.url,
		[EnvVariables.AI_INSTANCE_NAME]: buildConfig?.ai?.instance,
		[EnvVariables.AI_TOKEN]: buildConfig?.ai?.token,
		[EnvVariables.AI_PUBLIC_TOKEN]: buildConfig?.ai?.publicToken,
	};

	const optionsMapping: Partial<Record<EnvVariables, EnvValue>> = {
		[EnvVariables.FORCE_UI_LANG_SYNC]: options.forceUiLangSync,
		[EnvVariables.FEATURES]: options.features,
	};

	(Object.entries(envMapping) as EnvEntry[]).forEach(([key, value]) => {
		if (optionsMapping[key]) setEnvVar(key, optionsMapping[key]);
		if (process.env[key] === undefined && value) setEnvVar(key, value);
	});

	const existingKeys = Object.keys(envMapping).filter((key) => process.env[key]);
	if (existingKeys.length > 0) {
		ChalkLogger.log("Used parameters:");
		existingKeys.forEach((key) => {
			const readableKey = envVariableNames[key as EnvVariables];
			const value = secretEnvVariables.has(key as EnvVariables) ? "***" : process.env[key];
			ChalkLogger.log(`  ${readableKey}: "${value}"`);
		});
		ChalkLogger.log();
	}

	warnOnIncompleteAiSetup();
};

const warnOnIncompleteAiSetup = () => {
	const aiConfigured = process.env[EnvVariables.AI_SERVER_URL] && process.env[EnvVariables.AI_INSTANCE_NAME];
	if (!aiConfigured || process.env[EnvVariables.AI_PUBLIC_TOKEN]) return;

	ChalkLogger.warn(
		`AI search will not be enabled in the built site: ${EnvVariables.AI_PUBLIC_TOKEN} (build.ai.publicToken) is not set. `,
	);
	ChalkLogger.log();
};

const validateBaseUrl = (baseUrl: string | undefined): void => {
	if (!baseUrl) return;

	let url: URL;
	try {
		url = new URL(baseUrl.trim());
	} catch {
		throw new CliUserError(`BaseUrl must be an absolute URL like "https://example.com". Received: "${baseUrl}"`);
	}

	if (!["http:", "https:"].includes(url.protocol)) {
		throw new CliUserError(`BaseUrl: expected protocol "http" or "https", got "${url.protocol}"`);
	}
};

// Without the module there is no git, and the versioned build would fail deep inside the catalog
// resolver with a "git call not supported" error. Checked before the app boots, so nothing runs.
const checkNativeGit = () => {
	if (hasNativeGit()) return;
	throw new CliUserError(
		[
			"Сборка версий недоступна: не загружается нативный модуль gramax-core-native",
			`Модуль собран под Linux x64 с glibc, текущая платформа -- ${process.platform} ${process.arch}.`,
			"npm ставит его вместе с gramax-cli как необязательную зависимость только на этой платформе.",
			"Уберите --versions, чтобы собрать один сайт по текущему состоянию папки.",
		].join("\n"),
	);
};

// `--versions` was asked for explicitly, so anything short of a versioned site is an error, not a
// quiet single-site build. Checked before the first write into the destination.
/**
 * The versions worth writing. The checked-out branch is already the unversioned site, and the dropdown
 * offers it as that site rather than as a version, so building it again writes a full copy nothing
 * links to. It stays in the list every site advertises -- that is what the dropdown filters against.
 *
 * A detached checkout has no branch to compare with, and `getCurrentBranchName` throws there; then
 * every resolved version is built, which is what a checkout with no branch of its own should get.
 */
const versionsToWrite = async (catalog: Catalog): Promise<RefInfo[]> => {
	const resolved = catalog.props.resolvedVersions ?? [];
	const branch = await catalog.repo.gvc.getCurrentBranchName().catch(() => null);
	return branch ? resolved.filter((version) => version.name !== branch) : resolved;
};

const checkVersionsResolved = (catalog: Catalog) => {
	if (!catalog.props.versions?.length)
		throw new CliUserError(
			[
				"Флаг --versions передан, но у каталога не задано свойство versions",
				"Добавьте маски веток и тегов в .doc-root.yaml.",
			].join("\n"),
		);

	if (!catalog.props.resolvedVersions?.length)
		throw new CliUserError(
			[
				"Ни одна версия не найдена",
				`versions: ${JSON.stringify(catalog.props.versions)}, подходящих веток и тегов в репозитории нет.`,
				"Проверьте, что каталог склонирован полностью: --depth 1 --single-branch оставляет одну ветку.",
			].join("\n"),
		);
};

// The version sites go under `dist/versions/<ref>/`, and the unversioned site of a catalog held in a
// folder of that name would be written to the same place. Checked before the first write.
const checkNoVersionsDirCollision = (catalogName: string) => {
	if (catalogName !== StaticSiteBuilder.versionsDir) return;
	throw new CliUserError(
		[
			`Папка каталога называется ${StaticSiteBuilder.versionsDir}`,
			`Сайты версий пишутся в ${StaticSiteBuilder.versionsDir}/<реф>/, и сайт текущего состояния занял бы ту же папку.`,
			"Переименуйте папку каталога или уберите --versions.",
		].join("\n"),
	);
};

/** The site of `version`, or the unversioned one: `versions/<ref>/<name>` or `<name>` in the build. */
const siteOf = (name: string, version?: RefInfo): StaticSite => ({
	name,
	prefix: version ? new Path([StaticSiteBuilder.versionsDir, version.name]) : Path.empty,
});

const getStorageTree = (sitePath: Path, targetDir: Path, fp: DiskFileProvider) => async () => {
	const baseDirPath = targetDir.join(sitePath, new Path(STORAGE_DIR_NAME));
	const resDir: DirectoryInfoBasic = {
		type: "dir",
		name: STORAGE_DIR_NAME,
		children: [],
	};

	const walkDir = async (dir: Path, dirInfo: DirectoryInfoBasic) => {
		const items = await fp.getItems(dir);
		await items.forEachAsync(async (x) => {
			if (x.type === "dir") {
				const subDirInfo: DirectoryInfoBasic = {
					type: "dir",
					name: x.name,
					children: [],
				};

				dirInfo.children.push(subDirInfo);
				await walkDir(x.path, subDirInfo);
			} else {
				dirInfo.children.push({
					type: x.type,
					name: x.name,
				});
			}
		});
	};

	await walkDir(baseDirPath, resDir);

	return resDir;
};

const buildCommandFunction = async (options: BuildOptions) => {
	const {
		source,
		destination,
		SkipCheck,
		customCss,
		docxTemplates,
		baseUrl,
		copySiteUrl,
		siteFiles,
		pdfTemplates,
		Versions: versions,
		...configOptions
	} = options;

	const targetDir = new Path(destination);
	const fullPath = resolve(source);
	setRootPath(fullPath);

	await checkExistsPath(fullPath);
	const fp = new DiskFileProvider("");
	if (!(await fp.isFolder(new Path(fullPath)))) throw new CliUserError("The provided path is not a directory.");

	validateBaseUrl(baseUrl);
	if (versions) checkNativeGit();

	const baseName = basename(fullPath);
	await setEnv(fullPath, configOptions);
	setFeatureList();

	const appConfig = getConfig();
	appConfig.versioning.enabled = versions;
	appConfig.staticSiteCopyUrl = copySiteUrl || null;
	const app = await getApp(appConfig);
	app.parser.events.on("get-edit-transformers", ({ mutable, context }) => {
		if (context) mutable.nodeTransformers.push(dropStaticSrcOfMissingVideo(context));
	});
	const wm = app.wm.current();
	const catalog = await wm.getContextlessCatalog(baseName);
	if (!catalog?.getItems().length) throw new CliUserError("This is an empty catalog");
	if (versions) {
		checkVersionsResolved(catalog);
		checkNoVersionsDirCollision(baseName);
	}
	const versionsToBuild = versions ? await versionsToWrite(catalog) : [];

	if (!SkipCheck) {
		if (!(await check(baseName, undefined, false))) process.exit(1);
		ChalkLogger.log();
	}
	const assetsDir = new Path(dirname(fileURLToPath(import.meta.url)));

	await fp.copy(assetsDir.join(new Path(StaticSiteBuilder.readonlyDir)), targetDir);

	const templateHtml = await fp.read(targetDir.join(new Path("index.html")));

	const customStyles = await loadCustomStyles(customCss, fp);

	const lfs = new CliLfsPointerPuller(
		wm.getFileProvider(),
		new GitCommands(wm.getFileProvider().default(), catalog.basePath),
	);
	const videos = new CliVideoFiles(wm.getFileProvider(), lfs);

	/**
	 * The catalog to render for a version: its own git tree, mounted where the site will be written and
	 * therefore called `docs`, exactly like the unversioned one. The workspace's own handle for a version
	 * carries the ref in the name (`docs~release-1.0`), and that name would then reach every logic path,
	 * item ref and href of the page data -- the site would have to rename itself out of its own content.
	 */
	const versionCatalog = async (version: RefInfo, site: StaticSite) => {
		const fs = wm.getFileStructure();
		const path = site.prefix.join(new Path(site.name));
		const scope = GitTreeScopeParser.parse(version.name) ?? { reference: version.name };
		const git = new GitCommands(wm.getFileProvider().default(), catalog.basePath);

		fs.fp.mount(path, new GitTreeFileProvider(git, false, { path, scope }));

		const entry = await fs.getCatalogEntryByPath(path, false, {
			resolvedVersion: version,
			versions: catalog.props.versions,
			resolvedVersions: catalog.props.resolvedVersions,
		});
		entry.setRepository(catalog.repo);
		const loaded = await entry.load();
		// The loaded catalog does not keep the entry's repository, and without it the site cannot name the
		// branch its dropdown leads back to. No subscriptions: the build never writes to it.
		loaded.setRepository(catalog.repo, false);
		return loaded;
	};

	const buildOne = async (siteCatalog: Catalog, site: StaticSite) => {
		const sitePath = site.prefix.join(new Path(site.name));
		ChalkLogger.log(`Building ${sitePath.value}`, { styles: ["bold"] });
		const getCache = {
			tree: getStorageTree(sitePath, targetDir, fp),
		};

		return await new StaticSiteBuilder({ fp, app, html: templateHtml, getCache, videos, lfs }).generate(
			siteCatalog,
			targetDir,
			{
				site,
				customStyles,
				copyTemplate: {
					copyWordTemplatesFunction: copyWordTemplatesInCli({
						fp,
						catalogName: site.name,
						sourcePath: docxTemplates,
					}),
					copyPdfTemplatesFunction: copyPdfTemplatesInCli({
						fp,
						catalogName: site.name,
						sourcePath: pdfTemplates,
					}),
				},
				baseUrl,
				aiPublicToken: process.env[EnvVariables.AI_PUBLIC_TOKEN],
				advertiseVersions: versions,
			},
		);
	};

	// One site per resolved version (`versions/<ref>/docs`) plus one for HEAD (`docs`), the latter
	// owning the root redirect page and the SEO files.
	for (const version of [...versionsToBuild, null]) {
		const site = siteOf(baseName, version);
		const siteCatalog = version ? await versionCatalog(version, site) : catalog;
		// Every site's catalog is called `docs`, and the application caches per catalog name: the
		// navigation the previous site built would otherwise be served to this one.
		app.cache.invalidateCatalog({ workspacePath: wm.path(), catalogName: siteCatalog.name });
		const { catalogFiles } = await buildOne(siteCatalog, site);
		// The files of the unversioned site, the one built last: a copy of a site is taken of that one.
		if (siteFiles && !version) await fp.write(new Path(resolve(siteFiles)), JSON.stringify(catalogFiles));
	}
};

export default buildCommandFunction;
