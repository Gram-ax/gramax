import { ErrorDialog } from "@ext/errorHandlers/client/components/ErrorDialog";
import type { GetErrorComponentProps } from "@ext/errorHandlers/logic/GetErrorComponent";
import type { PushDeclinedByRemoteData } from "@ext/git/core/GitCommands/errors/LibGit2Error";
import t from "@ext/localization/locale/translate";
import { Alert, AlertDescription } from "@ui-kit/Alert";
import { IconTooltip } from "@ui-kit/IconTooltip";

/**
 * A server-side hook refused the push (protected branch, push rules, custom pre-receive).
 * Shows the plain explanation, the libgit2 status line behind a "?" tooltip,
 * and the server's own message in the neutral monospace block — no stacktrace.
 */
const PushDeclinedByRemoteErrorComponent = ({ error, onCancelClick }: GetErrorComponentProps) => {
	const data = error.props?.errorData as PushDeclinedByRemoteData | undefined;
	// The body's two lines go on either side of the server's message.
	const [diagnosis, recipe] = t("git.publish.error.declined.body").split("\n");

	return (
		<ErrorDialog
			details={false}
			error={error}
			kind="user-action"
			onCancelClick={onCancelClick}
			title={t("git.publish.error.declined.title")}
		>
			<p>
				{diagnosis}
				{data?.status && (
					<>
						{" "}
						<IconTooltip content={data.status} icon="circle-help" iconSize="sm" />
					</>
				)}
			</p>
			{data?.remoteMessage ? (
				<>
					<p>{t("git.publish.error.declined.remote-message")}</p>
					<Alert focus="high">
						<AlertDescription className="text-primary-fg m-0 whitespace-pre-wrap break-words p-0 text-left font-mono text-xs">
							{data.remoteMessage}
						</AlertDescription>
					</Alert>
				</>
			) : (
				<p>{t("git.publish.error.declined.no-reason")}</p>
			)}
			<p>{recipe}</p>
		</ErrorDialog>
	);
};

export default PushDeclinedByRemoteErrorComponent;
