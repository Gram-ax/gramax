import BootErrorPage from "@ext/errorHandlers/client/components/BootErrorPage";
import { ErrorDetails, hasStack } from "@ext/errorHandlers/client/components/ErrorDetails";
import describeError from "@ext/errorHandlers/client/logic/describeError";
import BootError from "@ext/errorHandlers/logic/BootError";
import type DefaultError from "@ext/errorHandlers/logic/DefaultError";
import GetErrorComponent from "@ext/errorHandlers/logic/GetErrorComponent";
import t from "@ext/localization/locale/translate";
import { translateTemplate } from "@ext/localization/locale/translateTemplate";
import { WORKSPACE_ACCESS_DENIED } from "@ext/workspace/error/WorkspaceAccessDenied";
import { Dialog } from "@ui-kit/Dialog";
import { PageState, PageStateDescription, PageStateFeatureIcon, PageStateTitle } from "@ui-kit/PageState";
import { TooltipProvider } from "@ui-kit/Tooltip";
import type { ReactNode } from "react";

const link = (href: string, text: string) => (
	<a href={href} rel="noreferrer" target="_blank">
		{text}
	</a>
);

const errorCodes: Record<string, { title: string; desc?: () => ReactNode }> = {
	wasmNotSupported: {
		title: "app.error.browser-not-supported.title",
		desc: () =>
			translateTemplate("app.error.browser-not-supported.desc", {
				browser: link(
					"https://gram.ax/resources/docs/app/web-editor",
					t("app.error.browser-not-supported.browser-link"),
				),
				download: link("https://gram.ax", t("app.error.browser-not-supported.download-link")),
			}),
	},
	notHttps: {
		title: "app.error.cannot-load",
		desc: () =>
			translateTemplate("app.error.not-https", {
				isolation: link(
					"https://developer.mozilla.org/en-US/docs/Web/API/Window/crossOriginIsolated",
					t("app.error.not-https-link"),
				),
			}),
	},
	generic: { title: "app.error.cannot-load" },
};

/** Boot failure: a full page, not a dialog, since there is no app behind it. */
const AppErrorContent = ({ error }: { error?: DefaultError }) => {
	if (error instanceof BootError) return <BootErrorPage error={error} />;

	const errorInfo = errorCodes[error?.props?.errorCode] ?? errorCodes.generic;

	// The one actionable boot failure; its actions live in the in-app dialog.
	if (error?.props?.errorCode === WORKSPACE_ACCESS_DENIED)
		return (
			// Nothing to dismiss to at boot, so "cancel" reloads to retry once access is granted.
			<Dialog open={true}>
				<GetErrorComponent error={error} onCancelClick={() => window.location.reload()} />
			</Dialog>
		);

	const description = describeError(error);
	const cause = error?.cause as Error;
	const showDetails = !errorInfo.desc && error && description.showCause && !error.props?.causeHidden;

	return (
		<div className="flex h-full w-full items-center justify-center p-4">
			<PageState className="min-w-0 max-w-full">
				<PageStateFeatureIcon className="text-status-error" icon="circle-x" />
				<PageStateTitle>{t(errorInfo.title as Parameters<typeof t>[0])}</PageStateTitle>
				<PageStateDescription className="whitespace-pre-line">
					{errorInfo.desc?.() ?? description.message ?? t("app.error.unknown-error")}
				</PageStateDescription>
				{showDetails && (
					<div className="mt-4 w-full min-w-0 max-w-xl text-left">
						<ErrorDetails
							cause={hasStack(cause) ? cause : error}
							className=""
							triggerRowClassName="justify-center"
						/>
					</div>
				)}
			</PageState>
		</div>
	);
};

// Rendered before the app and its providers: the copy button in the error details needs a tooltip provider of its own.
const AppError = ({ error }: { error?: DefaultError }) => (
	<TooltipProvider>
		<AppErrorContent error={error} />
	</TooltipProvider>
);

export default AppError;
