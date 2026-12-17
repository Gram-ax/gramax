import Date from "@components/Atoms/Date";
import t from "@ext/localization/locale/translate";
import { Alert, AlertDescription, AlertIcon } from "@ui-kit/Alert";
import { Button } from "@ui-kit/Button";
import type { WebPublishFailure } from "../model/webPublishView";

interface StaticSiteFailureAlertProps {
	failure: WebPublishFailure;
	/** For a failure that only a repeat of the same request can fix. */
	onRetry?: () => void;
	retryDisabled?: boolean;
}

export const StaticSiteFailureAlert = ({ failure, onRetry, retryDisabled }: StaticSiteFailureAlertProps) => (
	<Alert focus="medium" status="error">
		<AlertIcon icon="circle-alert" />
		<AlertDescription className="space-y-1 text-xs">
			<p>{t(failure.messageKey)}</p>
			{failure.reasonKey && <p>{t(failure.reasonKey)}</p>}
			<Date className="text-muted-foreground" date={failure.finishedAt} />
			{onRetry && (
				<Button disabled={retryDisabled} onClick={onRetry} size="sm" variant="outline">
					{t("catalog.share.retry-load")}
				</Button>
			)}
		</AlertDescription>
	</Alert>
);
