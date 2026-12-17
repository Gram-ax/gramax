import type ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import { extractCatalogName } from "@core-ui/utils/extractCatalogName";
import { PublishEmitter } from "@ext/git/actions/Publish/logic/PublishEmitter";
import usePublishProgress from "@ext/git/core/GitPublish/usePublishProgress";
import { AlertProgressConfirm } from "@ui-kit/AlertDialog";
import { type ReactNode, useState } from "react";

export type PublishFiles = { files: string[]; commitMessage: string };

export type PublishFilesDialogProps = {
	apiUrlCreator: ApiUrlCreator;
	title: ReactNode;
	description: ReactNode;
	details?: ReactNode;
	detailsText?: string;
	/** Hidden while the dialog prepares and publishes. */
	note?: ReactNode;
	/** Replaces the title while the dialog prepares and publishes. */
	runningTitle?: ReactNode;
	confirmText: string;
	cancelText: string;
	/** Runs on confirm and answers what to publish: repository paths and the commit message. No files, no publish. */
	prepare: () => Promise<PublishFiles>;
	/** `true` only when the files reached the storage. */
	onSettled: (published: boolean) => void;
};

/**
 * The one way an action publishes the files it changed without the publish panel: it asks first, then
 * publishes exactly those files through the same publish the panel runs, with its progress in this dialog.
 */
const PublishFilesDialog = ({
	apiUrlCreator,
	title,
	description,
	details,
	detailsText,
	note,
	runningTitle,
	confirmText,
	cancelText,
	prepare,
	onSettled,
}: PublishFilesDialogProps) => {
	const [open, setOpen] = useState(true);
	const [running, setRunning] = useState(false);
	const { progress } = usePublishProgress(extractCatalogName(apiUrlCreator.catalogName));

	const settle = (published: boolean) => {
		setOpen(false);
		onSettled(published);
	};

	const handleConfirm = async () => {
		setRunning(true);
		let published = false;
		try {
			const { files, commitMessage } = await prepare();
			if (files.length) published = await PublishEmitter.publish(apiUrlCreator, commitMessage, files);
		} finally {
			setRunning(false);
			settle(published);
		}
	};

	return (
		<AlertProgressConfirm
			cancelText={cancelText}
			confirmText={confirmText}
			description={description}
			details={details}
			detailsText={detailsText}
			icon="cloud-upload"
			note={!running && note}
			onCancel={() => {
				if (!running) settle(false);
			}}
			onConfirm={handleConfirm}
			open={open}
			progress={progress?.overallPercent}
			progressText={progress?.stage}
			running={running}
			title={running && runningTitle ? runningTitle : title}
		/>
	);
};

export default PublishFilesDialog;
