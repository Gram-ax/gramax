import { getExecutingEnvironment } from "@app/resolveModule/env";
import resolveModule from "@app/resolveModule/frontend";
import CloneProgress from "@components/HomePage/CardParts/CloneProgress";
import Path from "@core/FileProvider/Path/Path";
import IsMacService from "@core-ui/ContextServices/IsMac";
import WorkspaceService from "@core-ui/ContextServices/Workspace";
import { useApi } from "@core-ui/hooks/useApi";
import { useDownloadAsZip } from "@core-ui/hooks/useDownloadAsZip";
import { usePlatform } from "@core-ui/hooks/usePlatform";
import { useCatalogPropsStore } from "@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider";
import { ErrorDialog, type ErrorDialogAction, Paragraphs } from "@ext/errorHandlers/client/components/ErrorDialog";
import describeError from "@ext/errorHandlers/client/logic/describeError";
import type DefaultError from "@ext/errorHandlers/logic/DefaultError";
import type GetErrorComponent from "@ext/errorHandlers/logic/GetErrorComponent";
import ErrorType from "@ext/errorHandlers/model/ErrorTypes";
import useRemoteProgress from "@ext/git/actions/Clone/logic/useRemoteProgress";
import { ErrorLine } from "@ext/git/actions/RepositoryBroken/TechnicalDetails";
import t from "@ext/localization/locale/translate";
import { Dialog, DialogTrigger } from "@ui-kit/Dialog";
import { type ComponentProps, useCallback, useState } from "react";

const useEscapeHatchAction = (disabled: boolean): ErrorDialogAction => {
	const { isTauri } = usePlatform();
	const { download, isDownloading } = useDownloadAsZip();
	const workspace = WorkspaceService.current();
	const catalogPath = useCatalogPropsStore((state) => state.data?.basePath);
	const isMac = IsMacService.value;

	const path = new Path(workspace?.path).join(new Path(catalogPath)).value;
	const open = useCallback(() => resolveModule("showInFolder")(path), [path]);

	if (isTauri)
		return {
			text: isMac ? t("open-in.finder") : t("open-in.explorer"),
			onClick: open,
			variant: "outline",
			disabled,
		};

	return {
		text: t("git.error.broken.healthcheck.download-zip"),
		onClick: download,
		variant: "outline",
		startIcon: isDownloading ? "loader-circle" : "download",
		iconClassName: isDownloading ? "animate-spin" : "",
		disabled: disabled || getExecutingEnvironment() === "docportal" || isDownloading,
	};
};

export interface RepositoryHealthcheckDialogProps {
	cause?: Error;
	recoverError?: Error;
	inProgress?: boolean;
	progress?: ComponentProps<typeof CloneProgress>["progress"];
	escapeHatch: ErrorDialogAction;
	onIgnore: () => void;
	onRecover: () => void;
	title?: string;
	body?: string;
}

export const RepositoryHealthcheckDialog = ({
	cause,
	escapeHatch,
	inProgress,
	onIgnore,
	onRecover,
	progress,
	recoverError,
	title = t("git.error.broken.healthcheck.title"),
	body = t("git.error.broken.healthcheck.body"),
}: RepositoryHealthcheckDialogProps) => (
	<ErrorDialog
		details={cause ? { cause } : false}
		extraButtons={[escapeHatch]}
		footerStart={{
			text: t("git.error.broken.healthcheck.ignore.button"),
			onClick: onIgnore,
			variant: "link",
			status: "warning",
			disabled: inProgress,
			confirm: {
				title: t("git.error.broken.healthcheck.ignore.confirm.title"),
				description: t("git.error.broken.healthcheck.ignore.confirm.description"),
				status: "warning",
			},
		}}
		icon="triangle-alert"
		primaryButton={{
			text: t("git.error.broken.healthcheck.recover.button"),
			onClick: onRecover,
			// Recovery deletes every local branch: the dialog opens by itself, so Enter must not start it.
			autoFocus: false,
			disabled: inProgress,
			status: "warning",
		}}
		// Closing mid-recovery would leave the clone running with nothing reporting it.
		showCloseButton={!inProgress}
		title={title}
	>
		<Paragraphs nodes={body} />
		<p>{t("git.error.broken.healthcheck.recover.warning")}</p>
		{/* A recovery failure can be long; this line is the only way into `ErrorDetailsDialog`. */}
		<ErrorLine error={recoverError} />
		{inProgress && (
			<div className="flex w-full justify-center pt-2">
				<CloneProgress canCancel={false} progress={progress} />
			</div>
		)}
	</ErrorDialog>
);

export type RepositoryHealthcheckFailedProps = {
	trigger: JSX.Element;
	error: Error;
	defaultOpen?: boolean;
};

/** A cause the installation hides (`HIDE_ERROR_CAUSE`) arrives without its stack, but still with its message. */
export const visibleCause = (error: Error): Error | undefined => {
	const props = (error as DefaultError).props;
	if (props?.causeHidden || props?.showCause === false) return undefined;
	return (error.cause as Error) || error;
};

/** `ErrorModal` is mounted inside `CatalogStoreProvider`, so both entry points read the catalog from the store. */
const RepositoryHealthcheckRecovery = ({
	error,
	onClose,
	title,
	body,
}: {
	error: Error;
	onClose: () => void;
	title?: string;
	body?: string;
}) => {
	const catalogName = useCatalogPropsStore((state) => state.data?.name);

	const onRecoverCompleted = useCallback(() => {
		onClose();
		window.refreshPage();
	}, [onClose]);

	const { call: resetLock } = useApi({
		url: (api) => api.resetFileLock(),
		onDone: onRecoverCompleted,
		onFinally: onClose,
	});

	const {
		start,
		error: recoverError,
		isCloning: inProgress,
		progress,
	} = useRemoteProgress(catalogName, null, true, null, onRecoverCompleted);

	const { call: startRecovering, error: startRecoveringError } = useApi<{ started: boolean }>({
		url: (api) => api.startRecover(),
		onDone: ({ started }) => started && start(),
		opts: {
			consumeError: true,
		},
	});

	const escapeHatch = useEscapeHatchAction(inProgress);

	return (
		<RepositoryHealthcheckDialog
			body={body}
			cause={visibleCause(error)}
			escapeHatch={escapeHatch}
			inProgress={inProgress}
			onIgnore={resetLock}
			onRecover={startRecovering}
			progress={progress}
			recoverError={recoverError || startRecoveringError}
			title={title}
		/>
	);
};

/** `ErrorModal` has already opened the `Dialog`, so only the contents are rendered here. */
export const RepositoryHealthcheckError = ({
	error,
	onCancelClick,
}: ComponentProps<typeof GetErrorComponent>): JSX.Element => {
	const { title, message } = describeError(error);
	return <RepositoryHealthcheckRecovery body={message} error={error} onClose={onCancelClick} title={title} />;
};

const describeBreak = (error: Error) =>
	(error as DefaultError).type === ErrorType.Git ? describeError(error as DefaultError) : {};

export const RepositoryHealthcheckFailed = ({ trigger, error }: RepositoryHealthcheckFailedProps) => {
	const [open, setOpen] = useState(false);
	const onClose = useCallback(() => setOpen(false), []);
	const { title, message } = describeBreak(error);

	return (
		<Dialog modal onOpenChange={setOpen} open={open}>
			<DialogTrigger asChild>{trigger}</DialogTrigger>
			<RepositoryHealthcheckRecovery body={message} error={error} onClose={onClose} title={title} />
		</Dialog>
	);
};
