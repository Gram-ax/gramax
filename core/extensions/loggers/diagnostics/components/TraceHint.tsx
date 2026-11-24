import t from "@ext/localization/locale/translate";
import { translateTemplate } from "@ext/localization/locale/translateTemplate";
import IssueHref from "@ext/loggers/diagnostics/components/IssueHref";

export interface TraceHintProps {
	/** False in docportal and static export: no recording there, so the issue link is shown instead. */
	canRecord?: boolean;
	recording?: boolean;
	/** Prefilled into the issue the link opens. */
	details?: string;
}

const hintClassName = "text-muted text-sm";

export const TraceHint = ({ canRecord = true, details, recording = false }: TraceHintProps) => {
	if (!canRecord)
		return (
			<div className={hintClassName}>
				{translateTemplate("app-settings.diagnostics.retry-hint-report", {
					issue: <IssueHref details={details} />,
				})}
			</div>
		);

	return (
		<div className={hintClassName}>
			{recording ? t("app-settings.diagnostics.retry-hint-recording") : t("app-settings.diagnostics.retry-hint")}
		</div>
	);
};

export default TraceHint;
