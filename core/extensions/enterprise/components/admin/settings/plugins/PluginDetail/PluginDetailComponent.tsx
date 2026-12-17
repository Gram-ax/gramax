import type DefaultModal from "@core-ui/ContextServices/ModalToOpenService/components/DefaultModal";
import ModalToOpenService from "@core-ui/ContextServices/ModalToOpenService/ModalToOpenService";
import ModalToOpen from "@core-ui/ContextServices/ModalToOpenService/model/ModalsToOpen";
import { useAdminNavigation } from "@ext/enterprise/components/admin/contexts/AdminNavigationContext";
import { useSettingsWriteLock } from "@ext/enterprise/components/admin/contexts/ConfigStorageStatusContext";
import { useSettings } from "@ext/enterprise/components/admin/contexts/SettingsContext";
import { useAdminHeader } from "@ext/enterprise/components/admin/hooks/useAdminHeader";
import { useAlertMessage } from "@ext/enterprise/components/admin/hooks/useAlertMessage";
import { filterOutBuiltInPlugins } from "@ext/enterprise/components/admin/settings/plugins/filterOutBuiltInPlugins";
import { SettingValue } from "@ext/enterprise/components/admin/ui-kit/AdminSettingRow";
import { Button } from "@ext/enterprise/components/admin/ui-kit/Button";
import { WithTooltip } from "@ext/enterprise/components/admin/ui-kit/WithTooltip";
import { toGesErrorCode } from "@ext/enterprise/errors/GesError";
import { getGesErrorBadgeText, getGesErrorTitle, getSaveErrorText } from "@ext/enterprise/errors/getGesErrorText";
import { Page } from "@ext/enterprise/types/Page";
import type { PluginsSettings } from "@ext/enterprise/types/PluginsSettings";
import { getAdminPageTitle } from "@ext/enterprise/utils/getAdminPageTitle";
import t from "@ext/localization/locale/translate";
import {
	SettingsEmptyState,
	SettingsGroup,
	SettingsRow,
	settingsLabelClassName,
} from "@ext/settings/components/shared";
import { showPluginCompatibilityToast } from "@plugins/components/showPluginCompatibilityToast";
import { GRAMAX_SDK_VERSION, LEGACY_PLUGIN_MAX_SDK_VERSION } from "@plugins/constants/sdkVersion";
import { pluginValidator } from "@plugins/core/PluginValidator";
import { deletePlugin, togglePluginState } from "@plugins/store";
import { Icon } from "@ui-kit/Icon";
import { SwitchField } from "@ui-kit/Switch";
import type { ComponentProps, ReactNode } from "react";
import { useCallback, useMemo, useState } from "react";
import { Spinner } from "../../../ui-kit/Spinner";
import { TabErrorBlock } from "../../../ui-kit/TabErrorBlock";
import { TabInitialLoader } from "../../../ui-kit/TabInitialLoader";

type PluginFieldKey = "id" | "name" | "version" | "author" | "description" | "sdk-version" | "sdk-range";

const PluginField = ({ field, children }: { field: PluginFieldKey; children: ReactNode }) => (
	<SettingsRow
		control={<SettingValue>{children}</SettingValue>}
		controlWidth="field"
		label={<span className={settingsLabelClassName}>{t(`plugins.detail.fields.${field}`)}</span>}
		layout="inline"
		settingId={`plugin.${field}`}
	/>
);

const PluginDetailComponent = () => {
	const { pageParams, navigate } = useAdminNavigation(Page.PLUGIN_DETAIL);
	const { settings, gesUrl, update, ensureLoaded, isInitialLoading, isRefreshing, getTabError } = useSettings();
	const pluginsSettings = settings?.plugins;
	const [isProcessing, setIsProcessing] = useState(false);
	const saveError = useAlertMessage();
	const selectedPluginId = pageParams.selectedPluginId;

	const pluginConfig = useMemo(
		() => pluginsSettings?.plugins.find((p) => p.metadata.id === selectedPluginId),
		[pluginsSettings, selectedPluginId],
	);

	const isDisabled = pluginConfig?.metadata.disabled;

	const handleToggleState = useCallback(async () => {
		if (!selectedPluginId || isProcessing || !pluginsSettings || !pluginConfig) return;

		saveError.hide();
		setIsProcessing(true);
		try {
			const newDisabled = !isDisabled;
			if (!newDisabled && !pluginValidator.validateSdkCompatibility(pluginConfig.metadata).compatible) {
				showPluginCompatibilityToast(pluginConfig.metadata.name);
				return;
			}
			const updatedPlugins = pluginsSettings.plugins.map((p) =>
				p.metadata.id === selectedPluginId ? { ...p, metadata: { ...p.metadata, disabled: newDisabled } } : p,
			);
			// Filter out built-in plugins before saving to prevent duplicates
			const updatedSettings: PluginsSettings = { plugins: filterOutBuiltInPlugins(updatedPlugins) };
			await update("plugins", updatedSettings);
			await togglePluginState(selectedPluginId, newDisabled);
		} catch (e) {
			const code = toGesErrorCode(e);
			saveError.alert(getSaveErrorText(code, gesUrl), getGesErrorTitle(code), getGesErrorBadgeText(code));
		} finally {
			setIsProcessing(false);
		}
	}, [
		selectedPluginId,
		isDisabled,
		isProcessing,
		pluginsSettings,
		pluginConfig,
		update,
		saveError.hide,
		saveError.alert,
		gesUrl,
	]);

	const handleDelete = useCallback(async () => {
		if (!selectedPluginId || isProcessing || !pluginsSettings) return;

		saveError.hide();
		setIsProcessing(true);
		try {
			const updatedSettings: PluginsSettings = {
				plugins: filterOutBuiltInPlugins(
					pluginsSettings.plugins.filter((plugin) => plugin.metadata.id !== selectedPluginId),
				),
			};
			await update("plugins", updatedSettings);
			deletePlugin(selectedPluginId);

			navigate(Page.PLUGINS);
		} catch (e) {
			const code = toGesErrorCode(e);
			saveError.alert(getSaveErrorText(code, gesUrl), getGesErrorTitle(code), getGesErrorBadgeText(code));
			setIsProcessing(false);
		}
	}, [selectedPluginId, isProcessing, pluginsSettings, update, navigate, saveError.hide, saveError.alert, gesUrl]);

	const handleOpenDeleteModal = useCallback(() => {
		const modalId = ModalToOpenService.addModal<ComponentProps<typeof DefaultModal>>(ModalToOpen.DefaultModal, {
			title: t("plugins.delete-modal.title"),
			content: t("plugins.delete-modal.content").replace("{name}", pluginConfig?.metadata.name),
			description: t("plugins.delete-modal.description"),
			primaryButtonProps: {
				text: t("plugins.delete-modal.confirm"),
				onClick: () => {
					void handleDelete();
					ModalToOpenService.removeModal(modalId);
				},
			},
			secondaryButtonProps: {
				text: t("plugins.delete-modal.cancel"),
				onClick: () => ModalToOpenService.removeModal(modalId),
			},
			status: "warning",
			onClose: () => ModalToOpenService.removeModal(modalId),
		});
	}, [pluginConfig?.metadata.name, handleDelete]);

	const tabError = getTabError("plugins");
	const isContentUnavailable = isInitialLoading("plugins") || Boolean(tabError) || !pluginConfig;

	const { locked, hint } = useSettingsWriteLock();
	useAdminHeader({
		alert: saveError,
		title: (
			<>
				{getAdminPageTitle(Page.PLUGIN_DETAIL)} <Spinner show={isRefreshing("plugins")} size="small" />
			</>
		),
		actions: isContentUnavailable ? undefined : (
			<WithTooltip tooltip={hint}>
				<div className="flex gap-2">
					<SwitchField
						alignment="right"
						checked={!isDisabled}
						className="gap-2"
						disabled={isProcessing || locked}
						label={t("plugins.detail.current-status")}
						onCheckedChange={handleToggleState}
					/>
					<Button
						disabled={isProcessing || locked}
						onClick={handleOpenDeleteModal}
						status="error"
						variant="secondary"
					>
						<Icon icon="trash-2" size="md" />
						{t("plugins.detail.delete")}
					</Button>
				</div>
			</WithTooltip>
		),
	});

	if (isInitialLoading("plugins")) {
		return <TabInitialLoader />;
	}

	if (tabError) {
		return <TabErrorBlock code={tabError} onRetry={() => ensureLoaded("plugins", true)} />;
	}

	if (!selectedPluginId || !pluginConfig) {
		return (
			<SettingsEmptyState
				description={t("settings-empty.plugin-not-found.description")}
				icon="search-x"
				title={t("plugins.detail.not-found-title")}
			/>
		);
	}

	return (
		<SettingsGroup>
			<PluginField field="id">{selectedPluginId}</PluginField>
			<PluginField field="name">{pluginConfig.metadata.name || "—"}</PluginField>
			<PluginField field="version">{pluginConfig.metadata.version || "—"}</PluginField>
			<PluginField field="author">{pluginConfig.metadata.author || "—"}</PluginField>
			<PluginField field="description">{pluginConfig.metadata.description || "—"}</PluginField>
			<PluginField field="sdk-version">{GRAMAX_SDK_VERSION}</PluginField>
			<PluginField field="sdk-range">
				{pluginConfig.metadata.engines?.gramaxSdk ?? `<=${LEGACY_PLUGIN_MAX_SDK_VERSION}`}
			</PluginField>
		</SettingsGroup>
	);
};

export default PluginDetailComponent;
