import { refreshAvailableCatalogs } from "@components/HomePage/AvailableCatalogs/availableCatalogsStore";
import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import { useApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import { refreshPage } from "@core-ui/utils/initGlobalFuncs";
import { SettingsContext, type SettingsContextType } from "@ext/enterprise/components/admin/contexts/SettingsContext";
import { type AccessSave, savesGroups } from "@ext/enterprise/components/admin/settings/members/model/AccessSave";
import {
	getBulkRepoUserRules as getSharedBulkRepoUserRules,
	getUserRules as getSharedUserRules,
	type RoleRules,
} from "@ext/enterprise/components/admin/settings/members/model/roleRules";
import { type Settings, type TabKey, tabKeys } from "@ext/enterprise/types/EnterpriseAdmin";
import type { LoadOptionsParams } from "@ui-kit/AsyncSearchSelect";
import { type Dispatch, type ReactNode, type SetStateAction, useCallback, useEffect, useMemo, useState } from "react";
import { type GesErrorCode, toGesErrorCode } from "../../../../enterprise/errors/GesError";
import { GesCloudApi } from "../../../GesCloudApi";

const unsupported = async (): Promise<never> => {
	throw new Error("This settings operation is not implemented in enterprise-cloud");
};

const unsupportedSso = async (): Promise<never> => {
	throw new Error("SSO is not supported in enterprise-cloud");
};

// GES Cloud has no "reviewer" access role — only owner/editor/reader.
const withoutReviewer = (rules: RoleRules): RoleRules => ({
	...rules,
	roles: rules.roles.filter((role) => role !== "reviewer"),
});

const getUserRules = (): RoleRules => withoutReviewer(getSharedUserRules());
const getBulkRepoUserRules = (): RoleRules => withoutReviewer(getSharedBulkRepoUserRules());

const accessTabs = ["resources", "groups", "editors", "workspace"] as const;

const makeTabKeyMap = <T,>(val: T) => Object.fromEntries(tabKeys.map((t) => [t, val])) as Record<TabKey, T>;

const setAccessTabsValue = <T,>(setter: Dispatch<SetStateAction<Record<TabKey, T>>>, value: T) => {
	setter((prev) => {
		const next = { ...prev };
		for (const tab of accessTabs) next[tab] = value;
		return next;
	});
};
interface GesCloudSettingsProviderProps {
	children: ReactNode;
}

export const GesCloudWsSettingsProvider = ({ children }: GesCloudSettingsProviderProps) => {
	const [settings, setSettings] = useState<Partial<Settings>>({});
	const [allGitResources, setAllGitResources] = useState<string[]>([]);

	const [hasLoadedAccessSettings, setHasLoadedAccessSettings] = useState(false);
	const [initialLoading, setInitialLoading] = useState<Record<TabKey, boolean>>(makeTabKeyMap(true));
	const [refreshing, setRefreshing] = useState<Record<TabKey, boolean>>(makeTabKeyMap(false));
	const [tabErrors, setTabErrors] = useState<Record<TabKey, GesErrorCode | null>>(
		makeTabKeyMap<GesErrorCode | null>(null),
	);

	const { url: gesUrl } = PageDataContextService.value.conf.enterpriseCloud;
	const apiUrlCreator = useApiUrlCreator();
	const gesCloudApi = useMemo(() => new GesCloudApi(gesUrl), [gesUrl]);
	const refreshHomeCatalogs = useCallback(async () => {
		const { changed } = await refreshAvailableCatalogs(apiUrlCreator);
		if (changed) await refreshPage();
	}, [apiUrlCreator]);

	// Cloud keeps catalogs only: groups, workspace and editors fail as before, after the catalogs are saved.
	const saveAccess = useCallback(
		async (save: AccessSave) => {
			for (const resource of save.resources.upserts) await gesCloudApi.saveGitResource(resource);
			if (save.resources.deletes.length) await gesCloudApi.deleteGitResources(save.resources.deletes);
			await refreshHomeCatalogs();
			if (savesGroups(save) || save.workspace || save.editors) await unsupported();
		},
		[gesCloudApi, refreshHomeCatalogs],
	);

	const searchBranches = useCallback(
		(resourceId: string, { searchQuery, signal }: LoadOptionsParams) =>
			gesCloudApi.searchGitBranches(resourceId, searchQuery, signal),
		[gesCloudApi],
	);

	const searchUsers = useCallback(
		(_query: string) =>
			gesCloudApi
				.getMembers()
				.then((members) => members.map((member) => ({ email: member.email, name: member.email }))),
		[gesCloudApi],
	);

	const searchUsersByEmails = useCallback(
		(emails: string[]) =>
			gesCloudApi
				.getMembers()
				.then((members) =>
					members
						.filter((member) => emails.includes(member.email))
						.map((member) => ({ email: member.email, name: member.email })),
				),
		[gesCloudApi],
	);

	const loadAccessSettings = useCallback(
		async (force = false) => {
			const isInitial = !hasLoadedAccessSettings && !force;

			if (isInitial) setAccessTabsValue(setInitialLoading, true);
			else setAccessTabsValue(setRefreshing, true);

			setAccessTabsValue(setTabErrors, null);

			try {
				const [repositoryData, allGitResourcesData] = await Promise.all([
					gesCloudApi.getRepositoryData(),
					gesCloudApi.getGitResources(),
				]);

				setSettings((prev) => ({
					...prev,
					resources: repositoryData.resources ?? [],
					editors: repositoryData.editors ?? { count: 0, editors: [] },
					workspace: repositoryData.workspace ?? prev.workspace,
					groups: {},
				}));

				setAllGitResources(allGitResourcesData);
				setHasLoadedAccessSettings(true);
			} catch (e) {
				const code = toGesErrorCode(e);
				setAccessTabsValue(setTabErrors, code);
			} finally {
				if (isInitial) setAccessTabsValue(setInitialLoading, false);
				else setAccessTabsValue(setRefreshing, false);
			}
		},
		[gesCloudApi, hasLoadedAccessSettings],
	);

	const ensureLoaded: SettingsContextType["ensureLoaded"] = useCallback(
		async (tab, force = false) => {
			if (accessTabs.includes(tab as (typeof accessTabs)[number])) {
				await loadAccessSettings(force);
			}
		},
		[loadAccessSettings],
	);

	useEffect(() => {
		void ensureLoaded("resources");
	}, [ensureLoaded]);

	const isInitialLoading = useCallback((tab: TabKey) => initialLoading[tab], [initialLoading]);
	const isRefreshing = useCallback((tab: TabKey) => refreshing[tab], [refreshing]);
	const getTabError = useCallback((tab: TabKey) => tabErrors[tab], [tabErrors]);

	const value = useMemo<SettingsContextType>(
		() => ({
			settings,
			global: { allGitResources },
			gesUrl,
			globalError: null,
			reloadGlobal: unsupported,
			ssoUsersEnabled: true,
			ssoUsersEagerList: true,
			ssoUsersRegistry: false,
			ssoGroupsEnabled: false,
			update: unsupported,
			saveAccess,
			checkStyleGuide: unsupported,
			healthcheckStyleGuide: unsupported,
			healthcheckDataProvider: unsupported,
			searchUsers,
			searchUsersByEmails,
			searchGroups: unsupportedSso,
			searchGroupsByIds: unsupportedSso,
			searchBranches,
			searchGitGroups: unsupported,
			getGitGroup: unsupported,
			getUserRules,
			getBulkRepoUserRules,
			getQuizUsersAnswers: unsupported,
			getQuizDetailedUserAnswers: unsupported,
			exportQuizResults: unsupported,
			getQuizForms: unsupported,
			getQuizFormAnswers: unsupported,
			searchAnsweredUsers: unsupported,
			getMetricsTableData: unsupported,
			loadFilteredChartData: unsupported,
			getMetricsVisitorsCount: unsupported,
			getMetricsUsers: unsupported,
			getMetricsCatalogs: unsupported,
			exportViewHistory: unsupported,
			exportSearchStatistics: unsupported,
			getSearchMetricsCatalogs: unsupported,
			ensureLoaded,
			getSearchTableData: unsupported,
			getSearchQueryDetails: unsupported,
			getArticleRatings: unsupported,
			getFeedbackRatingsReport: unsupported,
			getFeedbackComments: unsupported,
			setFeedbackProcessed: unsupported,
			deleteFeedbackComment: unsupported,
			deleteFeedbackRating: unsupported,
			exportFeedbackReport: unsupported,
			getFeedbackCommentThread: unsupported,
			getFeedbackReportOptions: unsupported,
			reportError: null,
			clearReportError: () => {},
			getLicenseInfo: unsupported,
			getSystemStatus: unsupported,
			isInitialLoading,
			isRefreshing,
			getTabError,
		}),
		[
			saveAccess,
			ensureLoaded,
			gesUrl,
			getTabError,
			isInitialLoading,
			isRefreshing,
			searchBranches,
			searchUsers,
			searchUsersByEmails,
			settings,
			allGitResources,
		],
	);

	return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
};
