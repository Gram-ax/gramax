import { useSettings } from "@ext/enterprise/components/admin/contexts/SettingsContext";
import { useAlertMessage } from "@ext/enterprise/components/admin/hooks/useAlertMessage";
import { useHealthCheck } from "@ext/enterprise/components/admin/settings/HealthCheck";
import { QuizTestsTable } from "@ext/enterprise/components/admin/settings/quiz/components/QuizTestsTable";
import { QuizFormsTab } from "@ext/enterprise/components/admin/settings/quiz/forms/QuizFormsTab";
import { QuizFormView } from "@ext/enterprise/components/admin/settings/quiz/QuizFormView";
import { QuizPageHeader } from "@ext/enterprise/components/admin/settings/quiz/QuizPageHeader";
import { QuizTabs } from "@ext/enterprise/components/admin/settings/quiz/QuizTabs";
import { useQuizView } from "@ext/enterprise/components/admin/settings/quiz/useQuizView";
import { ServiceUnavailableState } from "@ext/enterprise/components/admin/ui-kit/ServiceUnavailableState";
import { TabErrorBlock } from "@ext/enterprise/components/admin/ui-kit/TabErrorBlock";
import { toGesErrorCode } from "@ext/enterprise/errors/GesError";
import { getGesErrorBadgeText, getGesErrorTitle, getSaveErrorText } from "@ext/enterprise/errors/getGesErrorText";
import { useCallback, useEffect, useState } from "react";

export interface QuizSettings {
	enabled: boolean;
}

const QuizComponent = () => {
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
	const { isHealthy, recheck } = useHealthCheck({
		healthcheckDataProvider,
	});
	const [localSettings, setLocalSettings] = useState<QuizSettings>({ enabled: false });
	const [isSaving, setIsSaving] = useState(false);
	const saveError = useAlertMessage();
	const { view, openForm, back, setTab } = useQuizView();

	useEffect(() => {
		setLocalSettings(settings?.quiz || { enabled: false });
	}, [settings?.quiz]);

	const handleSave = useCallback(
		async (enabled: boolean) => {
			saveError.hide();
			setIsSaving(true);
			try {
				await update("quiz", { enabled });
			} catch (e) {
				const code = toGesErrorCode(e);
				saveError.alert(getSaveErrorText(code, gesUrl), getGesErrorTitle(code), getGesErrorBadgeText(code));
			} finally {
				setIsSaving(false);
			}
		},
		[update, saveError.hide, saveError.alert, gesUrl],
	);

	const tabError = getTabError("quiz");
	const pending = isInitialLoading("quiz") || isHealthy === undefined;
	const isContentUnavailable = pending || Boolean(tabError) || isHealthy === false;

	const tabs = view.tab === "form" ? null : <QuizTabs onChange={setTab} value={view.tab} />;

	const header =
		view.tab === "form" ? null : (
			<QuizPageHeader
				alert={saveError}
				enabled={localSettings.enabled}
				isContentUnavailable={isContentUnavailable}
				isHealthy={isHealthy}
				isRefreshing={isRefreshing("quiz")}
				isSaving={isSaving}
				onToggle={handleSave}
			/>
		);

	if (tabError)
		return (
			<>
				{header}
				<TabErrorBlock code={tabError} onRetry={() => ensureLoaded("quiz", true)} />
			</>
		);

	if (isHealthy === false) return <ServiceUnavailableState onRetry={recheck} service="database" />;

	return (
		<div className="flex flex-col h-full gap-3">
			{header}
			{(pending || localSettings.enabled) && (
				<>
					<div className="flex flex-col flex-1 min-h-0">
						{view.tab === "forms" && (
							<QuizFormsTab
								isHealthy={isHealthy === true}
								isLoading={pending}
								onOpen={openForm}
								tabs={tabs}
							/>
						)}
						{view.tab === "answers" && (
							<QuizTestsTable isHealthy={isHealthy === true} isLoading={pending} leading={tabs} />
						)}
						{view.tab === "form" && (
							<QuizFormView
								articleId={view.articleId}
								onBack={back}
								title={view.title}
								version={view.version}
							/>
						)}
					</div>
				</>
			)}
		</div>
	);
};

export default QuizComponent;
