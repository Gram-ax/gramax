import { getExecutingEnvironment } from "@app/resolveModule/env";
import resolveModule from "@app/resolveModule/frontend";
import openNewTab from "@core-ui/utils/openNewTab";
import { ErrorDialog, type ErrorDialogAction } from "@ext/errorHandlers/client/components/ErrorDialog";
import type { GetErrorComponentProps } from "@ext/errorHandlers/logic/GetErrorComponent";
import t from "@ext/localization/locale/translate";
import systemSettingsUrl from "@ext/workspace/error/systemSettingsUrl";
import tccCategory from "@ext/workspace/error/tccCategory";
import { InlineCode } from "@ui-kit/InlineCode";

/**
 * Shown when the OS refuses a workspace directory. Only macOS gates directories behind a settings
 * pane we can deep-link into; on Windows and Linux the refusal is ordinary filesystem permissions,
 * so the useful move there is to put the directory in front of the user in their file manager.
 */
const WorkspaceAccessDeniedError = ({ error, onCancelClick }: GetErrorComponentProps) => {
	const path = error.props?.path as string;

	// Desktop first, user agent second. The directory lives wherever the backend runs, so a Mac
	// browser pointed at a Linux server must not be told to open macOS Privacy & Security — and
	// no browser can grant TCC anyway.
	const isDesktop = getExecutingEnvironment() === "tauri";
	const settingsUrl = isDesktop
		? systemSettingsUrl(typeof navigator === "undefined" ? undefined : navigator.userAgent)
		: null;

	// The macOS pane has a toggle per category, named after the category rather than the folder.
	// Name it when the path is under one; outside them there is nothing specific to point at.
	const category = tccCategory(path);
	const hint = !settingsUrl
		? t("errors.workspace-access-denied-other")
		: category
			? t("errors.workspace-access-denied-macos-category", { category: t(`errors.tcc-category.${category}`) })
			: t("errors.workspace-access-denied-macos");

	const action: ErrorDialogAction | undefined = settingsUrl
		? { text: t("errors.open-system-settings"), onClick: () => openNewTab(settingsUrl) }
		: isDesktop && path
			? { text: t("open-in.explorer"), onClick: () => resolveModule("openInExplorer")(path) }
			: undefined;

	return (
		<ErrorDialog
			error={error}
			kind="user-action"
			onCancelClick={onCancelClick}
			primaryButton={action}
			title={t("errors.workspace-access-denied-title")}
		>
			<p>{path ? t("errors.workspace-access-denied") : t("errors.workspace-access-denied-title")}</p>
			{/* Own line: mid-sentence the path wraps and cuts the text in half. */}
			{path && (
				<p className="break-all">
					<InlineCode>{path}</InlineCode>
				</p>
			)}
			<p>{hint}</p>
		</ErrorDialog>
	);
};

export default WorkspaceAccessDeniedError;
