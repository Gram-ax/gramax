import WorkspaceAssetsService from "@core-ui/ContextServices/WorkspaceAssetsService";
import { useApi } from "@core-ui/hooks/useApi";
import type { AccessSave } from "@ext/enterprise/components/admin/settings/members/model/AccessSave";
import type EnterpriseService from "@ext/enterprise/EnterpriseService";
import type { Settings } from "@ext/enterprise/types/EnterpriseAdmin";
import { setStateObjectValue } from "@ext/enterprise/utils/setStateObjectValue";
import { type Dispatch, type SetStateAction, useCallback, useMemo } from "react";

export type UpdatePayloads = {
	workspace: Settings["workspace"];
	editors: Settings["editors"];
	mail: Settings["mail"];
	guests: Settings["guests"];
	errorCheck: Settings["errorCheck"];
	search: Settings["search"];
	styleGuide: Settings["styleGuide"];
	plugins: Settings["plugins"];
	quiz: Settings["quiz"];
	feedback: Settings["feedback"];
	scheduledPublish: Settings["scheduledPublish"];
	metrics: { enabled: boolean };
};

interface UseConfigUpdatersArgs {
	settings: Partial<Settings>;
	enterpriseService: EnterpriseService;
	token: string;
	setSettings: Dispatch<SetStateAction<Partial<Settings>>>;
}

export const useConfigUpdaters = (args: UseConfigUpdatersArgs) => {
	const { settings, enterpriseService, token, setSettings } = args;
	const { refreshStyle, refreshHomeLogo } = WorkspaceAssetsService.value();

	const { call: refreshWorkspace } = useApi({
		url: (api) => api.refreshEnterpriseWorkspace(),
	});

	const showSavedWorkspace = useCallback(
		async (workspace: Settings["workspace"]) => {
			setStateObjectValue(setSettings, "workspace", workspace);
			await refreshWorkspace?.();
			refreshStyle?.();
			await refreshHomeLogo?.();
		},
		[setSettings, refreshWorkspace, refreshStyle, refreshHomeLogo],
	);

	const saveAccess = useCallback(
		async (save: AccessSave) => {
			await enterpriseService.saveAccess(token, save);
			if (save.editors) setStateObjectValue(setSettings, "editors", save.editors);
			if (save.workspace) await showSavedWorkspace(save.workspace);
		},
		[enterpriseService, token, setSettings, showSavedWorkspace],
	);

	const updateHandlers: { [K in keyof UpdatePayloads]: (value: UpdatePayloads[K]) => Promise<void> } = useMemo(
		() => ({
			editors: async (editors) => {
				await enterpriseService.setEditors(token, editors);
				setStateObjectValue(setSettings, "editors", editors);
			},
			workspace: async (workspace) => {
				await enterpriseService.setWorkspace(token, workspace);
				await showSavedWorkspace(workspace);
			},
			mail: async (mail) => {
				await enterpriseService.setMail(token, mail);
			},
			guests: async (guests) => {
				await enterpriseService.setGuests(token, guests);
				setStateObjectValue(setSettings, "guests", guests);
			},
			errorCheck: async (errorCheck) => {
				await enterpriseService.setErrorCheck(token, errorCheck);
				setStateObjectValue(setSettings, "errorCheck", errorCheck);
				await refreshWorkspace?.();
			},
			search: async (search) => {
				await enterpriseService.setSearch(token, search);
				setStateObjectValue(setSettings, "search", search);
			},
			styleGuide: async (styleGuide) => {
				await enterpriseService.setStyleGuide(token, styleGuide);
				setStateObjectValue(setSettings, "styleGuide", styleGuide);
				await refreshWorkspace?.();
			},
			plugins: async (plugins) => {
				await enterpriseService.setPlugins(token, plugins);
				setStateObjectValue(setSettings, "plugins", plugins);
			},
			quiz: async (quiz) => {
				await enterpriseService.setQuizConfig(token, quiz);
				setStateObjectValue(setSettings, "quiz", quiz);
				await refreshWorkspace?.();
			},
			feedback: async (feedback) => {
				await enterpriseService.setFeedbackConfig(token, feedback);
				setStateObjectValue(setSettings, "feedback", feedback);
				await refreshWorkspace?.();
			},
			scheduledPublish: async (config) => {
				await enterpriseService.setScheduledPublishConfig(token, config);
				setStateObjectValue(setSettings, "scheduledPublish", config);
			},
			metrics: async (metricsConfig) => {
				await enterpriseService.setMetricsConfig(token, metricsConfig);
				setStateObjectValue(setSettings, "metrics", {
					...settings?.metrics,
					enabled: metricsConfig.enabled,
				} as Settings["metrics"]);
			},
		}),
		[enterpriseService, settings?.metrics, token, refreshWorkspace, setSettings, showSavedWorkspace],
	);

	const update = useCallback(
		<K extends keyof UpdatePayloads>(tab: K, value: UpdatePayloads[K]): Promise<void> => {
			return updateHandlers[tab](value);
		},
		[updateHandlers],
	);

	return { update, saveAccess };
};
