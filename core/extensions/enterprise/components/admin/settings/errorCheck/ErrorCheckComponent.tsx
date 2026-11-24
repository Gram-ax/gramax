import type { IconCode } from "@components/Atoms/Icon/LucideIcon";
import type { CatalogErrorGroupKey } from "@core/FileStructue/Catalog/CatalogErrorGroups";
import { CatalogErrorGroups } from "@core/FileStructue/Catalog/CatalogErrorGroups";
import useCheck from "@core-ui/hooks/useCheck";
import { cn } from "@core-ui/utils/cn";
import { useSettingsWriteLock } from "@ext/enterprise/components/admin/contexts/ConfigStorageStatusContext";
import { useSettings } from "@ext/enterprise/components/admin/contexts/SettingsContext";
import { useAlertMessage } from "@ext/enterprise/components/admin/hooks/useAlertMessage";
import { useTabGuard } from "@ext/enterprise/components/admin/hooks/useTabGuard";
import { SettingsPageLayout } from "@ext/enterprise/components/admin/ui-kit/SettingsPageLayout";
import { SettingsSection } from "@ext/enterprise/components/admin/ui-kit/SettingsSection";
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

const RuleRow = ({ group, level, disabled, onChange }: RuleRowProps) => (
	<li className="flex items-center justify-between gap-6 py-3" data-qa={`error-check-rule-${group}`}>
		<div className={cn("min-w-0 space-y-0.5", level === "ignore" && "opacity-60")}>
			<div className="text-sm font-medium text-primary-fg">{getGroupName(group)}</div>
			<div className="text-sm text-muted">{getGroupRule(group)}</div>
		</div>
		<Select disabled={disabled} onValueChange={(value) => onChange(value as ErrorCheckLevel)} value={level}>
			<SelectTrigger aria-label={getGroupName(group)} className="w-52 shrink-0">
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
	</li>
);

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
			<SettingsSection
				description={t("enterprise.admin.error-check.description")}
				title={t("enterprise.admin.error-check.rules")}
			>
				<ul className="divide-y divide-secondary-border border-y border-secondary-border">
					{groups.map((group) => (
						<RuleRow
							disabled={isSaving || locked}
							group={group}
							key={group}
							level={levels[group]}
							onChange={(level) => setLevels((prev) => ({ ...prev, [group]: level }))}
						/>
					))}
				</ul>
			</SettingsSection>
		</SettingsPageLayout>
	);
};

export default ErrorCheckComponent;
