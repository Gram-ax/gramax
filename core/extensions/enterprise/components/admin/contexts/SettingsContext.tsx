import SourceDataService from "@core-ui/ContextServices/SourceDataService";
import { useConfigLoaders } from "@ext/enterprise/components/admin/hooks/useConfigLoaders";
import { type UpdatePayloads, useConfigUpdaters } from "@ext/enterprise/components/admin/hooks/useConfigUpdaters";
import { type FeedbackReports, useFeedbackReports } from "@ext/enterprise/components/admin/hooks/useFeedbackReports";
import { useSearchMetrics } from "@ext/enterprise/components/admin/hooks/useSearchMetrics";
import { useStorageAwareUpdaters } from "@ext/enterprise/components/admin/hooks/useStorageAwareUpdaters";
import type { AccessSave } from "@ext/enterprise/components/admin/settings/members/model/AccessSave";
import {
	getBulkRepoUserRules,
	getUserRules,
	type RoleRules,
} from "@ext/enterprise/components/admin/settings/members/model/roleRules";
import type { AnonymousFilter } from "@ext/enterprise/components/admin/settings/metrics/filters";
import type { ArticleRatingsResponse } from "@ext/enterprise/components/admin/settings/metrics/search/ratings/ArticleRatingsTableConfig";
import type { SearchTableDataResponse } from "@ext/enterprise/components/admin/settings/metrics/search/table/SearchMetricsTableConfig";
import type {
	ChartDataPoint,
	GetSearchMetricsCatalogs,
	MetricsCatalogsResponse,
	MetricsUsersResponse,
	SearchQueryDetailsResponse,
	TableDataResponse,
} from "@ext/enterprise/components/admin/settings/metrics/types";
import { filterOutBuiltInPlugins } from "@ext/enterprise/components/admin/settings/plugins/filterOutBuiltInPlugins";
import type { QuizTableFilters } from "@ext/enterprise/components/admin/settings/quiz/components/QuizTableControls";
import type {
	QuizAttemptData,
	QuizFormAnswers,
	QuizFormSummary,
	QuizTest,
	SearchedAnsweredUsers,
} from "@ext/enterprise/components/admin/settings/quiz/types/QuizComponentTypes";
import type { GitGroup } from "@ext/enterprise/components/admin/settings/workspace/types/WorkspaceComponent";
import type {
	RequestCursor,
	RequestData,
} from "@ext/enterprise/components/admin/ui-kit/table/LazyInfinityTable/LazyInfinityTable";
import type EnterpriseService from "@ext/enterprise/EnterpriseService";
import type {
	LicenseInfo,
	QuizResultsExportParams,
	SearchStatisticsExportParams,
	searchGroupInfo,
	searchUserInfo,
	UsersConnector,
	ViewHistoryExportParams,
} from "@ext/enterprise/EnterpriseService";
import { type GesErrorCode, toGesErrorCode } from "@ext/enterprise/errors/GesError";
import { type LoadableTab, type Settings, type TabKey, tabKeys } from "@ext/enterprise/types/EnterpriseAdmin";
import type { Page } from "@ext/enterprise/types/Page";
import { getAdminPageTitle } from "@ext/enterprise/utils/getAdminPageTitle";
import { getEnterpriseSourceData } from "@ext/enterpriseCommon/logic/storage/getEnterpriseSourceData";
import { logError } from "@ext/loggers/opentelemetry";
import type { CheckChunk, CheckOverrideSettings, CheckSuggestion } from "@ics/gx-vector-search";
import type { PluginConfig } from "@plugins/types";
import type { LoadOptionsParams } from "@ui-kit/AsyncSearchSelect";
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";

type SettingsState = Partial<Settings>;

type BuiltInModulesSettings = Pick<SettingsState, "styleGuide" | "quiz" | "scheduledPublish">;
interface BuiltInPluginDefinition {
	id: string;
	icon: string;
	navigateTo: string;
	getSettings: (settings: BuiltInModulesSettings) => BuiltInModulesSettings[keyof BuiltInModulesSettings] | undefined;
}

export const BUILT_IN_PLUGIN_DEFINITIONS: BuiltInPluginDefinition[] = [
	{
		id: "styleGuide",
		icon: "file-check2",
		navigateTo: "styleGuide",
		getSettings: (settings: SettingsState) => settings?.styleGuide,
	},
	{
		id: "quiz",
		icon: "file-question-mark",
		navigateTo: "quiz",
		getSettings: (settings: SettingsState) => settings?.quiz,
	},
	{
		id: "scheduledPublish",
		icon: "clock",
		navigateTo: "",
		getSettings: (settings: SettingsState) => settings?.scheduledPublish,
	},
];

const makeTabKeyMap = <T,>(val: T) => Object.fromEntries(tabKeys.map((t) => [t, val])) as Record<TabKey, T>;

const GIT_RESOURCES_PAGE_SIZE = 100;

const loadAllGitResources = async (enterpriseService: EnterpriseService, token: string): Promise<string[]> => {
	const acc: string[] = [];
	for (let pageNum = 1; ; pageNum++) {
		const { repos, total } = await enterpriseService.getResources(token, pageNum);
		acc.push(...(repos ?? []));
		// `total` counts the whole page: GES leaves the workspace tools out of `repos`.
		if (!repos || total < GIT_RESOURCES_PAGE_SIZE) return acc;
	}
};

export type SettingsContextType = FeedbackReports & {
	settings: Readonly<SettingsState>;
	global: { allGitResources: string[] };
	gesUrl: string;
	globalError: GesErrorCode | null;
	reloadGlobal: () => Promise<void>;
	/** Null until GES confirms the connector status. */
	ssoUsersEnabled: boolean | null;
	ssoUsersEagerList: boolean;
	/** Users come from the registry of SSO sign-ins: one not in it has nowhere to be kept without an access. */
	ssoUsersRegistry: boolean;
	ssoGroupsEnabled: boolean;
	update: <K extends keyof UpdatePayloads>(tab: K, value: UpdatePayloads[K]) => Promise<void>;
	saveAccess: (save: AccessSave) => Promise<void>;
	checkStyleGuide: (
		chunks: CheckChunk[],
		providers: ["languageTool" | "llm"],
		overrideSettings?: CheckOverrideSettings,
		checkSpelling?: boolean,
		signal?: AbortSignal,
	) => Promise<CheckSuggestion[]>;
	healthcheckStyleGuide: () => Promise<boolean>;
	healthcheckDataProvider: () => Promise<boolean>;
	searchUsers: (query: string) => Promise<searchUserInfo[]>;
	searchUsersByEmails: (emails: string[]) => Promise<searchUserInfo[]>;
	searchGroups: (query: string) => Promise<searchGroupInfo[]>;
	searchGroupsByIds: (ids: string[]) => Promise<searchGroupInfo[]>;
	searchBranches: (repoName: string, params: LoadOptionsParams) => Promise<string[]>;
	searchGitGroups: (params: LoadOptionsParams) => Promise<GitGroup[]>;
	getGitGroup: (id: number, signal?: AbortSignal) => Promise<GitGroup | null>;
	getUserRules: () => RoleRules;
	getBulkRepoUserRules: () => RoleRules;
	getQuizUsersAnswers: (
		cursor: RequestCursor,
		limit: number,
		filters: QuizTableFilters,
	) => Promise<RequestData<QuizTest>>;
	getQuizDetailedUserAnswers: (testId: number) => Promise<QuizAttemptData>;
	exportQuizResults: (params: QuizResultsExportParams, signal?: AbortSignal) => Promise<Blob>;
	getQuizForms: () => Promise<QuizFormSummary[]>;
	getQuizFormAnswers: (articleId: number, range: { from?: Date; to?: Date }) => Promise<QuizFormAnswers>;
	searchAnsweredUsers: (query: string) => Promise<SearchedAnsweredUsers[]>;
	getMetricsTableData: (
		cursor?: number,
		startDate?: string,
		endDate?: string,
		sortBy?: string,
		sortOrder?: string,
		userEmails?: string[],
		anonymousFilter?: AnonymousFilter,
		catalogFilter?: string[],
	) => Promise<TableDataResponse | null>;
	loadFilteredChartData: (
		startDate: string,
		endDate: string,
		articleIds?: number[],
		userEmails?: string[],
		anonymousFilter?: AnonymousFilter,
		catalogFilter?: string[],
	) => Promise<ChartDataPoint[] | null>;
	getMetricsVisitorsCount: (
		startDate: string,
		endDate: string,
		articleIds?: number[],
		userEmails?: string[],
		anonymousFilter?: AnonymousFilter,
		catalogFilter?: string[],
	) => Promise<number | null>;
	getMetricsUsers: (search?: string, limit?: number, cursor?: number) => Promise<MetricsUsersResponse | null>;
	getMetricsCatalogs: (search?: string, limit?: number, cursor?: number) => Promise<MetricsCatalogsResponse | null>;
	exportViewHistory: (params: ViewHistoryExportParams, signal?: AbortSignal) => Promise<Blob>;
	exportSearchStatistics: (params: SearchStatisticsExportParams, signal?: AbortSignal) => Promise<Blob>;
	getSearchMetricsCatalogs: GetSearchMetricsCatalogs;
	ensureLoaded: (tab: LoadableTab, force?: boolean) => Promise<void>;
	getSearchTableData: (
		cursor?: string,
		sortBy?: string,
		sortOrder?: string,
		limit?: number,
	) => Promise<SearchTableDataResponse | null>;
	getSearchQueryDetails: (
		query: string,
		startDate: string,
		endDate: string,
		cursor?: number,
		sortBy?: string,
		sortOrder?: string,
		limit?: number,
		userEmails?: string[],
	) => Promise<SearchQueryDetailsResponse | null>;
	getArticleRatings: (
		startDate: string,
		endDate: string,
		cursor?: string,
		sortBy?: string,
		sortOrder?: string,
		limit?: number,
		catalogFilter?: string[],
		userEmails?: string[],
	) => Promise<ArticleRatingsResponse | null>;
	getLicenseInfo: () => Promise<LicenseInfo>;
	getSystemStatus: (signal?: AbortSignal) => Promise<import("@ext/enterprise/types/SystemStatus").SystemStatus>;
	isInitialLoading: (tab: TabKey) => boolean;
	isRefreshing: (tab: TabKey) => boolean;
	getTabError: (tab: TabKey) => GesErrorCode | null;
};

export const SettingsContext = createContext<SettingsContextType | null>(null);

type SettingsProviderProps = {
	children: ReactNode;
	enterpriseService: EnterpriseService;
	token: string;
};

export function SettingsProvider({ children, enterpriseService, token }: SettingsProviderProps) {
	const sourceDatas = SourceDataService.value;

	const [settings, setSettings] = useState<SettingsState>({});
	const [globalError, setGlobalError] = useState<GesErrorCode | null>(null);
	const [usersConnector, setUsersConnector] = useState<UsersConnector | null>(null);
	const usersConnectorRequest = useRef(0);
	const [hasGroups, setHasGroups] = useState(false);
	const [allGitResources, setAllGitResources] = useState<string[]>([]);
	const [initialLoading, setInitialLoading] = useState<Record<TabKey, boolean>>(makeTabKeyMap(true));
	const [refreshing, setRefreshing] = useState<Record<TabKey, boolean>>(makeTabKeyMap(false));
	const [tabErrors, setTabErrors] = useState<Record<TabKey, GesErrorCode | null>>(
		makeTabKeyMap<GesErrorCode | null>(null),
	);

	const { ensureLoaded } = useConfigLoaders({
		enterpriseService,
		setInitialLoading,
		setRefreshing,
		setSettings,
		setTabErrors,
		settings,
		token,
	});

	const { update, saveAccess } = useStorageAwareUpdaters(
		useConfigUpdaters({
			enterpriseService,
			setSettings,
			settings,
			token,
		}),
	);

	const {
		getMetricsTableData,
		loadFilteredChartData,
		getMetricsVisitorsCount,
		getSearchTableData,
		getSearchQueryDetails,
		getArticleRatings,
		getMetricsUsers,
		getMetricsCatalogs,
		getSearchMetricsCatalogs,
	} = useSearchMetrics({
		enterpriseService,
		setRefreshing,
		setTabErrors,
		settings,
		token,
	});

	const feedbackReports = useFeedbackReports({ enterpriseService, token });

	const isInitialLoading = useCallback((tab: TabKey) => initialLoading[tab], [initialLoading]);
	const isRefreshing = useCallback((tab: TabKey) => refreshing[tab], [refreshing]);
	const getTabError = useCallback((tab: TabKey) => tabErrors[tab], [tabErrors]);

	const loadGlobal = useCallback(async () => {
		const request = ++usersConnectorRequest.current;
		setUsersConnector(null);
		setGlobalError(null);
		const onError = (e: unknown) => setGlobalError(toGesErrorCode(e));
		await Promise.all([
			enterpriseService.checkConnector().then((connector) => {
				if (request === usersConnectorRequest.current) setUsersConnector(connector);
			}, onError),
			enterpriseService.checkGroupsConnector().then(setHasGroups, onError),
			loadAllGitResources(enterpriseService, token).then(setAllGitResources, onError),
		]);
	}, [enterpriseService, token]);

	useEffect(() => {
		void loadGlobal();
	}, [loadGlobal]);

	const healthcheckStyleGuide = useCallback(async () => {
		return await enterpriseService.checkStyleGuideHealth();
	}, [enterpriseService]);

	const healthcheckDataProvider = useCallback(async () => {
		return await enterpriseService.checkDataProviderHealth();
	}, [enterpriseService]);

	const checkStyleGuide = useCallback(
		async (
			chunks: CheckChunk[],
			providers: ["languageTool" | "llm"],
			overrideSettings?: CheckOverrideSettings,
			checkSpelling?: boolean,
			signal?: AbortSignal,
		) => {
			try {
				return await enterpriseService.checkStyleGuide(
					chunks,
					providers,
					overrideSettings,
					checkSpelling,
					signal,
				);
			} catch (e) {
				logError("style-guide-example-check-failed", e);
				throw e;
			}
		},
		[enterpriseService],
	);

	const getQuizUsersAnswers = async (
		cursor: RequestCursor,
		limit: number,
		filters?: QuizTableFilters,
	): Promise<RequestData<QuizTest>> => {
		return await enterpriseService.getQuizUsersAnswers(token, limit, cursor, filters);
	};

	const getQuizForms = useCallback(() => enterpriseService.getQuizForms(token), [enterpriseService, token]);

	const getQuizFormAnswers = useCallback(
		(articleId: number, range: { from?: Date; to?: Date }) =>
			enterpriseService.getQuizFormAnswers(token, articleId, range),
		[enterpriseService, token],
	);

	const searchAnsweredUsers = async (query: string): Promise<SearchedAnsweredUsers[]> => {
		return await enterpriseService.searchQuizAnsweredUsers(token, query);
	};

	const getQuizDetailedUserAnswers = async (testId: number): Promise<QuizAttemptData> => {
		return await enterpriseService.getQuizDetailedUserAnswers(token, testId);
	};

	const searchUsers = useCallback(
		async (query: string): Promise<searchUserInfo[]> => {
			const enterpriseSource = getEnterpriseSourceData(sourceDatas, enterpriseService.getGesUrl());
			return enterpriseService.getUsers(query, enterpriseSource?.token ?? "");
		},
		[enterpriseService],
	);

	const searchUsersByEmails = useCallback(
		async (emails: string[]): Promise<searchUserInfo[]> => {
			const enterpriseSource = getEnterpriseSourceData(sourceDatas, enterpriseService.getGesUrl());
			return enterpriseService.getUsersByEmails(emails, enterpriseSource?.token ?? "");
		},
		[enterpriseService],
	);

	const searchGroups = useCallback(
		async (query: string): Promise<searchGroupInfo[]> => {
			const enterpriseSource = getEnterpriseSourceData(sourceDatas, enterpriseService.getGesUrl());
			return enterpriseService.getGroups(query, enterpriseSource?.token ?? "");
		},
		[enterpriseService],
	);

	const searchGroupsByIds = useCallback(
		async (ids: string[]): Promise<searchGroupInfo[]> => {
			const enterpriseSource = getEnterpriseSourceData(sourceDatas, enterpriseService.getGesUrl());
			return enterpriseService.getGroupsByIds(ids, enterpriseSource?.token ?? "");
		},
		[enterpriseService],
	);

	const searchBranches = useCallback(
		async (repoName: string, { searchQuery, signal }: LoadOptionsParams): Promise<string[]> => {
			try {
				return await enterpriseService.getBranches(token, repoName, searchQuery, signal);
			} catch {
				return [];
			}
		},
		[enterpriseService, token],
	);

	const getSystemStatus = useCallback(
		(signal?: AbortSignal) => enterpriseService.getSystemStatus(token, signal),
		[enterpriseService, token],
	);
	const searchGitGroups = useCallback(
		({ searchQuery, signal }: LoadOptionsParams) => enterpriseService.getGitGroups(token, searchQuery, signal),
		[enterpriseService, token],
	);

	const getLicenseInfo = useCallback(() => enterpriseService.getLicenseInfo(token), [enterpriseService, token]);
	const getGitGroup = useCallback(
		(id: number, signal?: AbortSignal) => enterpriseService.getGitGroup(token, id, signal),
		[enterpriseService, token],
	);
	const exportViewHistory = useCallback(
		(params: ViewHistoryExportParams, signal?: AbortSignal) =>
			enterpriseService.exportViewHistory(token, params, signal),
		[enterpriseService, token],
	);
	const exportSearchStatistics = useCallback(
		(params: SearchStatisticsExportParams, signal?: AbortSignal) =>
			enterpriseService.exportSearchStatistics(token, params, signal),
		[enterpriseService, token],
	);
	const exportQuizResults = useCallback(
		(params: QuizResultsExportParams, signal?: AbortSignal) =>
			enterpriseService.exportQuizResults(token, params, signal),
		[enterpriseService, token],
	);

	const settingsWithBuiltInModules = useMemo((): SettingsState => {
		const modulePlugins: PluginConfig[] = BUILT_IN_PLUGIN_DEFINITIONS.map((def) => {
			const currentSettings = def.getSettings(settings);
			const isEnabled = currentSettings?.enabled ?? false;

			return {
				metadata: {
					...def,
					name: getAdminPageTitle(def.id as Page),
					version: "-",
					entryPoint: "",
					disabled: !isEnabled,
					isBuiltIn: true,
					onSave: async (newSettings: BuiltInModulesSettings[keyof BuiltInModulesSettings]) => {
						await update(def.id as keyof BuiltInModulesSettings, newSettings);
					},
				},
				script: "",
			};
		});
		const customPlugins = filterOutBuiltInPlugins(settings?.plugins?.plugins ?? []);

		return {
			...settings,
			plugins: {
				plugins: [...modulePlugins, ...customPlugins],
			},
		};
	}, [settings, update]);

	return (
		<SettingsContext.Provider
			value={{
				settings: settingsWithBuiltInModules,
				global: { allGitResources },
				gesUrl: enterpriseService.getGesUrl(),
				globalError,
				reloadGlobal: loadGlobal,
				ssoUsersEnabled: usersConnector === null ? null : usersConnector !== "none",
				ssoUsersEagerList: usersConnector === "registry",
				ssoUsersRegistry: usersConnector === "registry",
				ssoGroupsEnabled: hasGroups,
				update,
				checkStyleGuide,
				saveAccess,
				searchUsers,
				searchUsersByEmails,
				searchGroups,
				searchGroupsByIds,
				searchBranches,
				searchGitGroups,
				getGitGroup,
				getUserRules,
				getBulkRepoUserRules,
				ensureLoaded,
				healthcheckStyleGuide,
				healthcheckDataProvider,
				searchAnsweredUsers,
				getQuizUsersAnswers,
				getQuizDetailedUserAnswers,
				exportQuizResults,
				getMetricsTableData,
				loadFilteredChartData,
				getMetricsVisitorsCount,
				getSearchTableData,
				getSearchQueryDetails,
				getArticleRatings,
				...feedbackReports,
				getLicenseInfo,
				getSystemStatus,
				getMetricsUsers,
				getMetricsCatalogs,
				exportViewHistory,
				exportSearchStatistics,
				getSearchMetricsCatalogs,
				getQuizForms,
				getQuizFormAnswers,
				isInitialLoading,
				isRefreshing,
				getTabError,
			}}
		>
			{children}
		</SettingsContext.Provider>
	);
}

export function useSettings() {
	const context = useContext(SettingsContext);
	if (!context) {
		throw new Error("useSettings must be used within a SettingsProvider");
	}
	return context;
}
