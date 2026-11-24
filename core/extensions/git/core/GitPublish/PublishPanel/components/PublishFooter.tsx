import { useApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import { cn } from "@core-ui/utils/cn";
import { BRANCH_PANEL_ID } from "@ext/git/actions/Branch/BranchPanel/constants";
import SyncService from "@ext/git/actions/Sync/logic/SyncService";
import { useDiffExtendedMode } from "@ext/git/core/Diff/components/store/DiffExtendedModeStore";
import t from "@ext/localization/locale/translate";
import useIsSourceDataValid from "@ext/storage/components/useIsSourceDataValid";
import { Button } from "@ui-kit/Button";
import { usePanelToggle } from "@ui-kit/FloatingPanel";
import { PopoverInput } from "@ui-kit/Input";
import { AutogrowTextarea } from "@ui-kit/Textarea";
import { type ReactNode, Suspense } from "react";
import { ConnectStorageButton } from "./ConnectStorageButton";
import { PublishSubmit } from "./PublishSubmit";

export type PublishFooterProps = {
	message: string;
	fileCount: number;
	totalBytes: number;
	isPublishing: boolean;
	isInputDisabled: boolean;
	isPublishDisabled: boolean;
	/** Why publishing is off right now. Without it a disabled button says nothing to anyone. */
	publishDisabledReason?: string;
	isProtectedBranch: boolean;
	hasGitConflicts: boolean;
	onMessageChange: (message: string) => void;
	onPublish: () => void;
	/** The error check of the articles, right above the message box or, without it, the button it can block. */
	check?: ReactNode;
	conflicts?: ReactNode;
};

export const PublishFooter = ({
	message,
	fileCount,
	totalBytes,
	isPublishing,
	isInputDisabled,
	isPublishDisabled,
	publishDisabledReason,
	isProtectedBranch,
	hasGitConflicts,
	onMessageChange,
	onPublish,
	check,
	conflicts,
}: PublishFooterProps) => {
	const apiUrlCreator = useApiUrlCreator();
	const canPush = useIsSourceDataValid();
	const { open: openBranchPanel } = usePanelToggle(BRANCH_PANEL_ID);
	// New users stall on the commit message box, so it lives in advanced mode; without it the offered message is published.
	const extendedMode = useDiffExtendedMode();

	const action = () => {
		if (!canPush) return <ConnectStorageButton />;

		if (isProtectedBranch)
			return (
				<Button className="w-full shadow-none" onClick={() => openBranchPanel()} startIcon="plus">
					{t("add-new-branch")}
				</Button>
			);

		if (hasGitConflicts)
			return (
				<Button className="w-full shadow-none" onClick={() => void SyncService.sync(apiUrlCreator, true)}>
					{t("git.publish.error.resolve-conflicts")}
				</Button>
			);

		return (
			<PublishSubmit
				disabledReason={publishDisabledReason}
				fileCount={fileCount}
				isDisabled={isPublishDisabled}
				isPublishing={isPublishing}
				onPublish={onPublish}
				totalBytes={totalBytes}
			/>
		);
	};

	return (
		<div className="flex shrink-0 flex-col gap-2 px-1 pb-1 pt-4">
			{(conflicts || check) && (
				<div className="flex flex-col">
					{conflicts}
					{check}
				</div>
			)}
			{extendedMode && (
				<Suspense
					fallback={
						<PopoverInput
							disabled={isInputDisabled}
							onChange={(value) => onMessageChange(value)}
							placeholder={`${t("commit-message")}...`}
							value={message ?? ""}
						/>
					}
				>
					<AutogrowTextarea
						className={cn(
							"!shadow-none hover:!shadow-none active:!shadow-none focus:!shadow-none focus-visible:!shadow-none",
							"invalid:!shadow-none invalid:hover:!shadow-none invalid:focus:!shadow-none",
							"aria-[invalid=true]:!shadow-none aria-[invalid=true]:hover:!shadow-none aria-[invalid=true]:focus:!shadow-none",
							"read-only:!shadow-none disabled:!shadow-none",
						)}
						disabled={isInputDisabled}
						maxRows={3}
						minRows={1}
						onChange={(event) => onMessageChange(event.target.value)}
						placeholder={`${t("commit-message")}...`}
						value={message ?? ""}
					/>
				</Suspense>
			)}
			{action()}
		</div>
	);
};
