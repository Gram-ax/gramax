import useCheck from "@core-ui/hooks/useCheck";
import { useSettings } from "@ext/enterprise/components/admin/contexts/SettingsContext";
import { WorkspaceTemplateUploads } from "@ext/enterprise/components/admin/settings/workspace/components/WorkspaceTemplateUploads";
import { useWorkspaceSettings } from "@ext/enterprise/components/admin/settings/workspace/hooks/useWorkspaceSettings";
import { Page } from "@ext/enterprise/types/Page";
import { useMemo } from "react";
import { useTabGuard } from "../../hooks/useTabGuard";
import { SettingsPageLayout } from "../../ui-kit/SettingsPageLayout";
import { WorkspaceLfs } from "./components/lfs/WorkspaceLfs";
import { WorkspaceRepositories } from "./components/repositories/WorkspaceRepositories";
import { WorkspaceInfoDefault } from "./components/WorkspaceInfo";
import { WorkspaceStyling } from "./components/WorkspaceStyling";

const useWorkspaceComponentCommon = () => {
	const { settings, ensureLoaded, getTabError, isInitialLoading, isRefreshing } = useSettings();

	const {
		savedSettings,
		localSettings,
		setLocalSettings,
		isSaving,
		handleInputChange,
		handleDefaultGroupChange,
		handleSave,
		saveError,
	} = useWorkspaceSettings();

	const isEqual = useCheck(savedSettings, localSettings);

	const isWorkspaceInitialLoading = isInitialLoading("workspace");

	useTabGuard({
		page: Page.WORKSPACE,
		hasChanges: () => {
			if (isWorkspaceInitialLoading || !savedSettings) {
				return false;
			}
			return !isEqual;
		},
		onSave: handleSave,
		onDiscard: () => {
			if (savedSettings) setLocalSettings(savedSettings);
		},
	});

	const isSaveDisabled = !localSettings.name || !localSettings.git.source.url || isEqual;

	return {
		ensureLoaded,
		isSaving,
		isWorkspaceInitialLoading,
		isWorkspaceRefreshing: isRefreshing("workspace"),
		localSettings,
		saveError,
		setLocalSettings,
		settings,
		tabError: getTabError("workspace"),
		handleInputChange,
		handleDefaultGroupChange,
		handleSave,
		isSaveDisabled,
	};
};

const WorkspaceComponent = () => {
	const {
		ensureLoaded,
		handleInputChange,
		handleDefaultGroupChange,
		handleSave,
		isSaving,
		isWorkspaceInitialLoading,
		isWorkspaceRefreshing,
		localSettings,
		saveError,
		setLocalSettings,
		settings,
		tabError,
		isSaveDisabled,
	} = useWorkspaceComponentCommon();

	const selectResources = useMemo(
		() => settings?.resources?.map((resource) => resource.id) ?? [],
		[settings?.resources],
	);

	return (
		<SettingsPageLayout
			contentClassName="space-y-0"
			isInitialLoading={isWorkspaceInitialLoading}
			isRefreshing={isWorkspaceRefreshing}
			isSaveDisabled={isSaveDisabled}
			isSaving={isSaving}
			onRetry={() => ensureLoaded("workspace", true)}
			onSave={handleSave}
			page={Page.WORKSPACE}
			saveError={saveError}
			tabError={tabError}
		>
			<WorkspaceInfoDefault
				localSettings={localSettings}
				onDefaultGroupChange={handleDefaultGroupChange}
				onInputChange={handleInputChange}
			/>
			<div className="pt-10">
				<WorkspaceRepositories
					localSettings={localSettings}
					selectResources={selectResources ?? []}
					setLocalSettings={setLocalSettings}
				/>
			</div>
			<WorkspaceLfs localSettings={localSettings} setLocalSettings={setLocalSettings} />
			<WorkspaceStyling localSettings={localSettings} setLocalSettings={setLocalSettings} />
			<WorkspaceTemplateUploads localSettings={localSettings} setLocalSettings={setLocalSettings} />
		</SettingsPageLayout>
	);
};

export default WorkspaceComponent;
