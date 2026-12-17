import { useSettings } from "@ext/enterprise/components/admin/contexts/SettingsContext";
import { useHealthCheck } from "@ext/enterprise/components/admin/settings/HealthCheck";
import { TabErrorBlock } from "@ext/enterprise/components/admin/ui-kit/TabErrorBlock";
import t from "@ext/localization/locale/translate";
import { type ReactNode, useEffect } from "react";

interface ReportShell {
	/** Why the report has no table: an error, no database, the module off. */
	placeholder: ReactNode | null;
	/** The table shows and loads while the settings and the database are still being checked. */
	pending: boolean;
}

/** Why a report page shows no table, checked before the report asks GES for rows: a report of a module that is off or
 * has no database asks for nothing. */
export const useFeedbackReportShell = (): ReportShell => {
	const {
		settings,
		ensureLoaded,
		getTabError,
		isInitialLoading,
		healthcheckDataProvider,
		reportError,
		clearReportError,
	} = useSettings();
	const { isHealthy } = useHealthCheck({ healthcheckDataProvider });
	const tabError = getTabError("feedback");
	// A report page starts clean: the error of a report seen before is no answer to this page.
	useEffect(clearReportError, [clearReportError]);

	const shell = (placeholder: ReactNode | null, pending = false): ReportShell => ({ placeholder, pending });
	if (tabError) return shell(<TabErrorBlock code={tabError} onRetry={() => ensureLoaded("feedback", true)} />);
	// Clearing the error makes the report ready again, and a report that turns ready reads its rows anew.
	if (reportError) return shell(<TabErrorBlock code={reportError} onRetry={clearReportError} />);
	if (isInitialLoading("feedback") || isHealthy === undefined) return shell(null, true);
	if (isHealthy === false)
		return shell(<p className="text-muted">{t("enterprise.admin.feedback.database-required")}</p>);
	if (!settings?.feedback?.enabled) {
		return shell(<p className="text-muted">{t("enterprise.admin.feedback.report.module-off")}</p>);
	}
	return shell(null);
};
