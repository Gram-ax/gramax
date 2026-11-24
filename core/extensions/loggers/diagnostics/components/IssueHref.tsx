import t from "@ext/localization/locale/translate";
import issueUrl from "@ext/loggers/diagnostics/logic/issueUrl";
import { TextLink } from "@ui-kit/TextLink";

export interface IssueHrefProps {
	/** Goes into the report's log field. */
	details?: string;
	traceId?: string;
}

const IssueHref = ({ details, traceId }: IssueHrefProps) => (
	<TextLink className="whitespace-nowrap" href={issueUrl({ details, traceId })} rel="noreferrer" target="_blank">
		{t("app-settings.diagnostics.report-issue")}
	</TextLink>
);

export default IssueHref;
