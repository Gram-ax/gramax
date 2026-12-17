import resolveBackendModule, { initBackendModules } from "@app/resolveModule/backend";
import { getExecutingEnvironment } from "@app/resolveModule/env";
import { ContextFactory } from "@core/Context/ContextFactory";
import DiskFileProvider from "@core/FileProvider/DiskFileProvider/DiskFileProvider";
import MountFileProvider from "@core/FileProvider/MountFileProvider/MountFileProvider";
import Path from "@core/FileProvider/Path/Path";
import FileStructureEventHandlers from "@core/FileStructue/events/FileStuctureEventHandlers";
import { XxHash } from "@core/Hash/Hasher";
import HashItemProvider from "@core/Hash/HashItemProvider";
import OperationMirror, { MIRROR_CHANNEL } from "@core/Operations/OperationMirror";
import OperationRegistry from "@core/Operations/OperationRegistry";
import AppTrash from "@core/Resource/AppTrash";
import ArticleRelations from "@core/Resource/ArticleRelations";
import ResourceUpdaterFactory from "@core/Resource/ResourceUpdaterFactory";
import CustomArticlePresenter from "@core/SitePresenter/CustomArticlePresenter";
import SitePresenterFactory from "@core/SitePresenter/SitePresenterFactory";
import YamlFileConfig from "@core/utils/YamlFileConfig";
import AgentManager from "@ext/agent/core/agentManager";
import { AiDataProvider } from "@ext/ai/logic/AiDataProvider";
import sendBug from "@ext/bugsnag/logic/sendBug";
import EnterpriseManager from "@ext/enterprise/EnterpriseManager";
import EnterpriseRouterPathEvents from "@ext/enterprise/pathname/EnterpriseRouterPathEvents";
import { GesCloudManager } from "@ext/enterprise-cloud/GesCloudManager";
import annotateBootEvent from "@ext/errorHandlers/logic/annotateBootEvent";
import BootError from "@ext/errorHandlers/logic/BootError";
import ArticleConflictEvents from "@ext/git/core/GitConflict/ArticleConflictEvents";
import GitConflictRepositoryEvents from "@ext/git/core/GitConflict/GitConflictRepositoryEvents";
import RepositoryProviderEventHandlers from "@ext/git/core/Repository/events/RepositoryProviderEventHandlers";
import RepositoryProvider from "@ext/git/core/Repository/RepositoryProvider";
import BugsnagLogger from "@ext/loggers/BugsnagLogger";
import { bootLogging } from "@ext/loggers/bootLogging";
import ConsoleLogger from "@ext/loggers/ConsoleLogger";
import type Logger from "@ext/loggers/Logger";
import MarkdownFormatter from "@ext/markdown/core/edit/logic/Formatter/Formatter";
import ParserEventHandlers from "@ext/markdown/core/Parser/events/ParserEventHandlers";
import MarkdownParser from "@ext/markdown/core/Parser/Parser";
import ParserContextFactory from "@ext/markdown/core/Parser/ParserContext/ParserContextFactory";
import { TicketManager } from "@ext/security/logic/TicketManager/TicketManager";
import { createWebSearcherManager } from "@ext/serach/createSearcherManager";
import SettingsResolver from "@ext/settings/logic/SettingsResolver";
import { YamlSettingsStore } from "@ext/settings/logic/SettingsStore";
import WorkspaceReviveRunningPublish from "@ext/storage/events/WorkspaceReviveRunningPublish";
import { SourceDataProvider } from "@ext/storage/logic/SourceDataProvider/logic/SourceDataProvider";
import { CLONE_KINDS } from "@ext/storage/logic/StorageProvider";
import { TableDB } from "@ext/tableDB/table";
import FSTemplateEvents from "@ext/templates/logic/FSTemplateEvents";
import { listenBroadcastFsEvents } from "@ext/Watchers/FsEventBroadcastListener";
import { PdfTemplateManager } from "@ext/wordExport/PdfTemplateManager";
import { WordTemplateManager } from "@ext/wordExport/WordTemplateManager";
import WorkspaceManager from "@ext/workspace/WorkspaceManager";
import { ClientAuthManagerProvider } from "../../core/extensions/security/logic/AuthManagerProvider";
import ApplicationCache from "../cache/ApplicationCache";
import { type AppConfig, type AppGlobalConfig, getConfig } from "../config/AppConfig";
import type Application from "../types/Application";
import applyWorkspaceServices from "../utils/applyWorkspaceServices";
import resolveWorkspaceServices from "../utils/resolveWorkspaceServices";

const sendBootError = (error: BootError) => sendBug(error, (event) => annotateBootEvent(event, error));

// Without it the desktop still plays catalog videos, downloaded whole after Play.
const startInAppMedia = async (logger: Logger) => {
	try {
		return await resolveBackendModule("startInAppMedia")();
	} catch (error) {
		logger.logError(error);
		return undefined;
	}
};

// Its module takes 200 ms to load, and most sessions play no video.
const onFirstVideo = (logger: Logger) => {
	let started: ReturnType<typeof startInAppMedia> | undefined;
	return () => {
		started ??= startInAppMedia(logger);
		return started;
	};
};

/** Tabs and windows of the application see each other's clones; a page rendered by the cli has no others. */
const mirrorClones = (operations: OperationRegistry): OperationMirror | null => {
	if (typeof BroadcastChannel === "undefined" || getExecutingEnvironment() === "cli") return null;
	const mirror = new OperationMirror(operations, new BroadcastChannel(MIRROR_CHANNEL), CLONE_KINDS);
	mirror.start();
	return mirror;
};

const init = async (config: AppConfig): Promise<Application> => {
	await bootLogging();

	await initBackendModules();

	// Started before the wasm module: a load that fails is the one report nobody can send by hand.
	const logger: Logger = config.isProduction ? await BugsnagLogger.init(config) : new ConsoleLogger();

	const initWasm = resolveBackendModule("initWasm");

	await initWasm?.(config.services.gitProxy.url).catch((error) => {
		if (error instanceof BootError) void sendBootError(error);
		throw error;
	});

	// The web build's e2e fixture can select read-only mode without a separate environment.
	try {
		if (window.localStorage.getItem("READ_ONLY") === "1") config.isReadOnly = true;
	} catch {
		// Platforms without the WASM storage preflight can still boot without this optional flag.
	}

	await XxHash.init();

	const fileConfig = await YamlFileConfig.readFromFile<AppGlobalConfig>(
		new DiskFileProvider(config.paths.data),
		new Path("config.yaml"),
	);

	const isUserInGramaxForFirstTime = fileConfig.get("workspaces") === undefined;

	const appStore = new YamlSettingsStore(fileConfig);
	const settings = new SettingsResolver(config, appStore);

	const operations = new OperationRegistry();
	const cache = new ApplicationCache();
	const rp = new RepositoryProvider(config, operations, cache, mirrorClones(operations));
	const em = new EnterpriseManager(config.enterprise, fileConfig);
	const templateEventHandlers = new FSTemplateEvents();

	const parser = new MarkdownParser();
	new ParserEventHandlers(parser).mount();

	const formatter = new MarkdownFormatter();
	new ArticleConflictEvents(formatter).mount();
	const tablesManager = new TableDB(parser);
	const parserContextFactory = new ParserContextFactory(config.paths.base, tablesManager, parser, formatter, rp);
	const relations = new ArticleRelations();
	const resourceUpdaterFactory = new ResourceUpdaterFactory(parser, parserContextFactory, formatter, relations);

	const wm = new WorkspaceManager(
		(path) => MountFileProvider.fromDefault(new Path(path)),
		(fs) => {
			new FileStructureEventHandlers(fs, resourceUpdaterFactory).mount();
			new GitConflictRepositoryEvents(fs, parser, formatter, parserContextFactory, rp).mount();
			new RepositoryProviderEventHandlers(fs, rp).mount();
			templateEventHandlers.mount(fs);
		},
		(workspace) => [new WorkspaceReviveRunningPublish(workspace, operations)],
		rp,
		config,
		fileConfig,
	);
	cache.mountWorkspace(wm);
	if (getExecutingEnvironment() === "web") listenBroadcastFsEvents(wm);
	const enterpriseCloudManager = new GesCloudManager(config.enterpriseCloud, fileConfig);

	if (getExecutingEnvironment() === "web")
		await enterpriseCloudManager.initEnabled(config.enterpriseCloud.enabled ?? isUserInGramaxForFirstTime);

	new EnterpriseRouterPathEvents(wm, enterpriseCloudManager, em).mount();
	tablesManager.mountWorkspaceManager(wm); // TODO: remove
	parserContextFactory.mount(
		wm,
		async () => settings.resolveServices(wm.maybeCurrent())?.["diagram-renderer"]?.endpoint,
	); // TODO: remove

	const sdp = new SourceDataProvider(wm);
	rp.addSourceDataProvider(sdp);

	const adp = new AiDataProvider(wm);

	const searcherManager = await createWebSearcherManager({
		relations,
		parser,
		parserContextFactory,
		wm,
		config,
		tablesManager,
	});
	await wm.readWorkspaces();
	const workspaceConfig = await wm.maybeCurrent()?.config();
	const services = resolveWorkspaceServices(config.services, workspaceConfig?.services);
	applyWorkspaceServices(settings, wm.maybeCurrent());

	const hashes = new HashItemProvider();
	const ticketManager = new TicketManager(config.tokens.share);
	const customArticlePresenter = new CustomArticlePresenter();
	const sitePresenterFactory = new SitePresenterFactory(
		wm,
		parser,
		parserContextFactory,
		rp,
		customArticlePresenter,
		config.isReadOnly,
		cache,
	);

	const amp = new ClientAuthManagerProvider(enterpriseCloudManager, em, wm);

	const contextFactory = new ContextFactory(config.tokens.cookie, amp);

	const wtm = new WordTemplateManager(wm);
	const ptm = new PdfTemplateManager(wm);
	const agentManager = await AgentManager.create(config);
	const appTrash = new AppTrash(
		new DiskFileProvider(config.paths.data),
		Date.now,
		() => wm.maybeCurrent()?.path() ?? null,
	);
	appTrash.cleanupInBackground();
	const getInAppMedia = getExecutingEnvironment() === "tauri" ? onFirstVideo(logger) : undefined;

	templateEventHandlers.withParser(parser, formatter, parserContextFactory);

	return {
		cache,
		amp,
		wm,
		em,
		rp,
		settings,
		adp,
		wtm,
		ptm,
		logger,
		parser,
		hashes,
		formatter,
		tablesManager,
		ticketManager,
		contextFactory,
		searcherManager,
		sitePresenterFactory,
		parserContextFactory,
		resourceUpdaterFactory,
		relations,
		appTrash,
		customArticlePresenter,
		enterpriseCloudManager,
		agentManager,
		getInAppMedia,
		operations,
		conf: {
			services,
			logo: config.logo,
			search: config.search,

			basePath: config.paths.base,
			disableSeo: config.disableSeo,
			hideErrorCause: config.hideErrorCause,

			isRelease: config.isRelease,
			isReadOnly: config.isReadOnly,
			isProduction: config.isProduction,

			metrics: config.metrics,
			version: config.version,
			buildVersion: config.buildVersion,
			bugsnagApiKey: config.bugsnagApiKey,

			portalAi: {
				enabled: config.portalAi.enabled,
			},

			forceUiLangSync: config.forceUiLangSync,
			staticSiteCopyUrl: config.staticSiteCopyUrl,
		},
	};
};

const container = window as unknown as {
	app?: Promise<Application>;
};

const getApp = (): Promise<Application> => {
	if (container.app != null) return container.app;
	const config = getConfig();
	container.app = init(config);
	return container.app;
};

export default getApp;
