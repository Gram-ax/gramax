import type { MetricsConfig, ServicesConfig } from "@app/config/AppConfig";
import type { ContextFactory } from "@core/Context/ContextFactory";
import type Path from "@core/FileProvider/Path/Path";
import type Hash from "@core/Hash/HashItemProvider";
import type OperationRegistry from "@core/Operations/OperationRegistry";
import type AppTrash from "@core/Resource/AppTrash";
import type ArticleRelations from "@core/Resource/ArticleRelations";
import type ResourceUpdaterFactory from "@core/Resource/ResourceUpdaterFactory";
import type CustomArticlePresenter from "@core/SitePresenter/CustomArticlePresenter";
import type SitePresenterFactory from "@core/SitePresenter/SitePresenterFactory";
import type AgentManager from "@ext/agent/core/agentManager";
import type { AiDataProvider } from "@ext/ai/logic/AiDataProvider";
import type EnterpriseManager from "@ext/enterprise/EnterpriseManager";
import type { GesCloudManager } from "@ext/enterprise-cloud/GesCloudManager";
import type GitRepositoryProvider from "@ext/git/core/Repository/RepositoryProvider";
import type { HealthcheckRegistry } from "@ext/healthcheck/HealthCheckRegistry";
import type { ReadContentHealthState } from "@ext/healthcheck/ReadContentHealthState";
import type Logger from "@ext/loggers/Logger";
import type MarkdownFormatter from "@ext/markdown/core/edit/logic/Formatter/Formatter";
import type MarkdownParser from "@ext/markdown/core/Parser/Parser";
import type ParserContextFactory from "@ext/markdown/core/Parser/ParserContext/ParserContextFactory";
import type { InAppMedia } from "@ext/media/logic/createInAppMedia";
import type { PortalVideoFiles } from "@ext/media/logic/PortalVideoFiles";
import type { MediaStream } from "@ext/media/stream";
import type { AuthManagerProvider } from "@ext/security/logic/AuthManagerProvider";
import type { TicketManager } from "@ext/security/logic/TicketManager/TicketManager";
import type SearcherManager from "@ext/serach/SearcherManager";
import type SettingsResolver from "@ext/settings/logic/SettingsResolver";
import type { TableDB } from "@ext/tableDB/table";
import type { PdfTemplateManager } from "@ext/wordExport/PdfTemplateManager";
import type { WordTemplateManager } from "@ext/wordExport/WordTemplateManager";
import type WorkspaceManager from "@ext/workspace/WorkspaceManager";
import type ApplicationCache from "../cache/ApplicationCache";

interface Application {
	cache: ApplicationCache;
	wm: WorkspaceManager;
	em: EnterpriseManager;
	hashes: Hash;
	logger: Logger;
	amp: AuthManagerProvider;
	parser: MarkdownParser;
	tablesManager: TableDB;
	rp: GitRepositoryProvider;
	adp: AiDataProvider;
	wtm: WordTemplateManager;
	ptm: PdfTemplateManager;
	formatter: MarkdownFormatter;
	ticketManager: TicketManager;
	contextFactory: ContextFactory;
	searcherManager: SearcherManager;
	parserContextFactory: ParserContextFactory;
	sitePresenterFactory: SitePresenterFactory;
	resourceUpdaterFactory: ResourceUpdaterFactory;
	relations: ArticleRelations;
	appTrash: AppTrash;
	customArticlePresenter: CustomArticlePresenter;
	settings: SettingsResolver;
	enterpriseCloudManager: GesCloudManager;
	agentManager: AgentManager;
	operations: OperationRegistry;
	healthcheckRegistry?: HealthcheckRegistry;
	portalMedia?: MediaStream;
	portalVideoFiles?: PortalVideoFiles;
	getInAppMedia?: () => Promise<InAppMedia | undefined>;
	readContentHealthState?: Pick<ReadContentHealthState, "observe" | "recordFailure">;
	conf: {
		basePath: Path;
		version: string;
		buildVersion: string;

		isRelease: boolean;
		isReadOnly: boolean;
		isProduction: boolean;
		disableSeo: boolean;
		hideErrorCause: boolean;

		bugsnagApiKey: string;
		services: ServicesConfig;

		metrics: MetricsConfig;

		logo: {
			imageUrl: string;
			linkUrl: string;
			linkTitle: string;
		};

		allowedOrigins?: string[];

		portalAi: { enabled: boolean };

		search: {
			resourceSearchEnabled: boolean;
		};

		forceUiLangSync: boolean;
		staticSiteCopyUrl: string | null;
	};
}

export default Application;
