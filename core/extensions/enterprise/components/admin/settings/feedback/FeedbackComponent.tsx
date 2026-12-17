import { useSettingsWriteLock } from "@ext/enterprise/components/admin/contexts/ConfigStorageStatusContext";
import { useSettings } from "@ext/enterprise/components/admin/contexts/SettingsContext";
import { useAdminHeader } from "@ext/enterprise/components/admin/hooks/useAdminHeader";
import { useAlertMessage } from "@ext/enterprise/components/admin/hooks/useAlertMessage";
import { useHealthCheck } from "@ext/enterprise/components/admin/settings/HealthCheck";
import { Spinner } from "@ext/enterprise/components/admin/ui-kit/Spinner";
import { TabErrorBlock } from "@ext/enterprise/components/admin/ui-kit/TabErrorBlock";
import { TabInitialLoader } from "@ext/enterprise/components/admin/ui-kit/TabInitialLoader";
import { WithTooltip } from "@ext/enterprise/components/admin/ui-kit/WithTooltip";
import { toGesErrorCode } from "@ext/enterprise/errors/GesError";
import { getGesErrorBadgeText, getGesErrorTitle, getSaveErrorText } from "@ext/enterprise/errors/getGesErrorText";
import type { RatingSettings } from "@ext/enterprise/feedback/logic/articleRating";
import { Page } from "@ext/enterprise/types/Page";
import { getAdminPageTitle } from "@ext/enterprise/utils/getAdminPageTitle";
import t from "@ext/localization/locale/translate";
import { SwitchField } from "@ui-kit/Switch";
import { useCallback, useState } from "react";
import { RatingSettingsSection } from "./RatingSettingsSection";

export interface FeedbackSettings {
	enabled: boolean;
	rating: RatingSettings;
}

const FeedbackComponent = () => {
	const {
		settings,
		gesUrl,
		update,
		ensureLoaded,
		isInitialLoading,
		isRefreshing,
		getTabError,
		healthcheckDataProvider,
	} = useSettings();
	const { isHealthy, healthCheckLoader } = useHealthCheck({ healthcheckDataProvider });
	const feedback = settings?.feedback;
	const enabled = feedback?.enabled ?? false;
	const [isSaving, setIsSaving] = useState(false);
	const saveError = useAlertMessage();
	const { locked, hint } = useSettingsWriteLock();

	const handleSave = useCallback(
		async (next: FeedbackSettings) => {
			saveError.hide();
			setIsSaving(true);
			try {
				await update("feedback", next);
			} catch (e) {
				const code = toGesErrorCode(e);
				saveError.alert(getSaveErrorText(code, gesUrl), getGesErrorTitle(code), getGesErrorBadgeText(code));
			} finally {
				setIsSaving(false);
			}
		},
		[update, saveError.hide, saveError.alert, gesUrl],
	);

	const tabError = getTabError("feedback");
	const isContentUnavailable = isInitialLoading("feedback") || Boolean(tabError) || Boolean(healthCheckLoader);
	const noDatabase = isHealthy === false;

	useAdminHeader({
		alert: saveError,
		title: (
			<>
				{getAdminPageTitle(Page.FEEDBACK)} <Spinner show={isRefreshing("feedback")} size="small" />
			</>
		),
		actions: isContentUnavailable ? undefined : (
			<WithTooltip tooltip={noDatabase ? t("enterprise.admin.feedback.database-required") : hint}>
				<SwitchField
					alignment="right"
					checked={enabled}
					className="gap-2"
					disabled={isSaving || noDatabase || locked}
					label={
						enabled
							? t("enterprise.admin.module-switch.enabled")
							: t("enterprise.admin.module-switch.disabled")
					}
					onCheckedChange={(checked) => feedback && handleSave({ ...feedback, enabled: checked })}
				/>
			</WithTooltip>
		),
	});

	if (isInitialLoading("feedback")) return <TabInitialLoader />;
	if (tabError) return <TabErrorBlock code={tabError} onRetry={() => ensureLoaded("feedback", true)} />;
	if (healthCheckLoader) return healthCheckLoader;

	if (!feedback?.enabled) return null;
	return (
		<RatingSettingsSection
			disabled={isSaving || locked}
			onChange={(rating) => handleSave({ ...feedback, rating })}
			rating={feedback.rating}
		/>
	);
};

export default FeedbackComponent;
