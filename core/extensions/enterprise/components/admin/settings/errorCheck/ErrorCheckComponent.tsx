import type { IconCode } from "@components/Atoms/Icon/LucideIcon";
import type { CatalogErrorGroupKey } from "@core/FileStructue/Catalog/CatalogErrorGroups";
import { CatalogErrorGroups } from "@core/FileStructue/Catalog/CatalogErrorGroups";
import useCheck from "@core-ui/hooks/useCheck";
import { cn } from "@core-ui/utils/cn";
import { useSettingsWriteLock } from "@ext/enterprise/components/admin/contexts/ConfigStorageStatusContext";
import { useSettings } from "@ext/enterprise/components/admin/contexts/SettingsContext";
import { useAlertMessage } from "@ext/enterprise/components/admin/hooks/useAlertMessage";
import { useTabGuard } from "@ext/enterprise/components/admin/hooks/useTabGuard";
import { errorCheckSettingId } from "@ext/enterprise/components/admin/search/adminSettingsRegistry";
import { SettingsPageLayout } from "@ext/enterprise/components/admin/ui-kit/SettingsPageLayout";
import { toGesErrorCode } from "@ext/enterprise/errors/GesError";
import { getGesErrorBadgeText, getGesErrorTitle, getSaveErrorText } from "@ext/enterprise/errors/getGesErrorText";
import { Page } from "@ext/enterprise/types/Page";
import {
	type ErrorCheckConfig,
	type ErrorCheckLevel,
	errorCheckLevels,
	resolveErrorCheckLevels,
} from "@ext/healthcheck/logic/errorCheckLevels";
import { getGroupName, getGroupRule } from "@ext/healthcheck/logic/groupLabels";
import t from "@ext/localization/locale/translate";
import { SettingsGroup, SettingsRow, settingsLabelClassName } from "@ext/settings/components/shared";
import { Icon } from "@ui-kit/Icon";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@ui-kit/Select";
import { useCallback, useEffect, useState } from "react";

export type ErrorCheckSettings = ErrorCheckConfig;

const levelLook: Record<ErrorCheckLevel, { icon: IconCode; className: string }> = {
	error: { icon: "circle-x", className: "text-status-error-fg" },
	warning: { icon: "triangle-alert", className: "text-status-warning-fg" },
	ignore: { icon: "circle-off", className: "text-muted" },
};

const groups = Object.keys(CatalogErrorGroups) as CatalogErrorGroupKey[];

const LevelLabel = ({ level }: { level: ErrorCheckLevel }) => (
	<span className="flex items-center gap-2">
		<Icon className={cn("shrink-0", levelLook[level].className)} icon={levelLook[level].icon} size="md" />
		{t(`enterprise.admin.error-check.levels.${level}`)}
	</span>
);

interface RuleRowProps {
	group: CatalogErrorGroupKey;
	level: ErrorCheckLevel;
	disabled: boolean;
	onChange: (level: ErrorCheckLevel) => void;
}

const RuleRow = ({ group, level, disabled, onChange }: RuleRowProps) => {
	const dimmed = level === "ignore" ? "opacity-60" : undefined;

	return (
		<SettingsRow
			control={
				<Select disabled={disabled} onValueChange={(value) => onChange(value as ErrorCheckLevel)} value={level}>
					<SelectTrigger aria-label={getGroupName(group)}>
						<SelectValue>
							<LevelLabel level={level} />
						</SelectValue>
					</SelectTrigger>
					<SelectContent>
						{errorCheckLevels.map((option) => (
							<SelectItem key={option} value={option}>
								<LevelLabel level={option} />
							</SelectItem>
						))}
					</SelectContent>
				</Select>
			}
			controlWidth="field"
			description={<span className={dimmed}>{getGroupRule(group)}</span>}
			label={<span className={cn(settingsLabelClassName, dimmed)}>{getGroupName(group)}</span>}
			layout="inline"
			settingId={errorCheckSettingId(group)}
		/>
	);
};

const ErrorCheckComponent = () => {
	const { settings, gesUrl, update, ensureLoaded, isRefreshing, getTabError, isInitialLoading } = useSettings();
	const saved = settings?.errorCheck;
	const [levels, setLevels] = useState(() => resolveErrorCheckLevels(saved));
	const [isSaving, setIsSaving] = useState(false);
	const saveError = useAlertMessage();
	const isEqual = useCheck(resolveErrorCheckLevels(saved), levels);
	const { locked } = useSettingsWriteLock();

	useEffect(() => {
		setLevels(resolveErrorCheckLevels(saved));
	}, [saved]);

	const handleSave = useCallback(async () => {
		saveError.hide();
		setIsSaving(true);
		try {
			await update("errorCheck", levels);
		} catch (e) {
			const code = toGesErrorCode(e);
			saveError.alert(getSaveErrorText(code, gesUrl), getGesErrorTitle(code), getGesErrorBadgeText(code));
		} finally {
			setIsSaving(false);
		}
	}, [levels, update, saveError.hide, saveError.alert, gesUrl]);

	useTabGuard({
		page: Page.ERROR_CHECK,
		hasChanges: () => !isInitialLoading("errorCheck") && !!saved && !isEqual,
		onSave: handleSave,
		onDiscard: () => setLevels(resolveErrorCheckLevels(saved)),
	});

	const tabError = getTabError("errorCheck");

	return (
		<SettingsPageLayout
			isInitialLoading={!tabError && !saved}
			isRefreshing={isRefreshing("errorCheck")}
			isSaveDisabled={isEqual || isSaving || locked}
			isSaving={isSaving}
			onRetry={() => ensureLoaded("errorCheck", true)}
			onSave={handleSave}
			page={Page.ERROR_CHECK}
			saveError={saveError}
			tabError={tabError}
		>
			<SettingsGroup
				description={t("enterprise.admin.error-check.description")}
				title={t("enterprise.admin.error-check.rules")}
			>
				{groups.map((group) => (
					<RuleRow
						disabled={isSaving || locked}
						group={group}
						key={group}
						level={levels[group]}
						onChange={(level) => setLevels((prev) => ({ ...prev, [group]: level }))}
					/>
				))}
			</SettingsGroup>
		</SettingsPageLayout>
	);
};

export default ErrorCheckComponent;
