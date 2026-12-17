import { useCreepingPercent } from "@core-ui/hooks/useCreepingPercent";
import { usePercentText } from "@core-ui/hooks/usePercentText";
import { useCatalogPropsStore } from "@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider";
import { extractCatalogName } from "@core-ui/utils/extractCatalogName";
import useIsLongPublish from "@ext/git/core/GitPublish/useIsLongPublish";
import usePublishProgress from "@ext/git/core/GitPublish/usePublishProgress";
import t from "@ext/localization/locale/translate";
import { ProgressButton, useProgressFill } from "@ui-kit/ProgressButton";
import { DisabledReason } from "@ui-kit/Tooltip";
import { useRef } from "react";
import { PublishActionContent, type PublishActionView, publishTransferHint } from "./PublishActionContent";
import { PublishTransferHint } from "./PublishTransferHint";
import { usePublishActionState } from "./usePublishActionState";

export type PublishSubmitProps = {
	fileCount: number;
	totalBytes: number;
	/** This panel is publishing: from its first step, before any operation exists. */
	isPublishing: boolean;
	isDisabled: boolean;
	disabledReason?: string;
	onPublish: () => void;
};

const PUBLISH_START_PERCENT = 5;

const isBarView = (view: PublishActionView): boolean =>
	view === "publishing" || view === "cancelled" || view === "completed";

export const PublishSubmit = ({
	fileCount,
	totalBytes,
	isPublishing,
	isDisabled,
	disabledReason,
	onPublish,
}: PublishSubmitProps) => {
	const catalogName = useCatalogPropsStore((state) => extractCatalogName(state.data?.name));
	const publish = usePublishProgress(catalogName);
	const {
		phase,
		displayProgress,
		isCancelling,
		isContextVisible: isStateContextVisible,
		cancel,
	} = usePublishActionState({
		isPublishing,
		publish,
	});
	const reportedPercent =
		phase === "completed" ? 100 : phase === "idle" ? 0 : (displayProgress?.overallPercent ?? PUBLISH_START_PERCENT);
	const percent = useCreepingPercent(
		reportedPercent,
		phase === "publishing" ? "creep" : phase === "cancelled" ? "hold" : "exact",
	);
	const isLong = useIsLongPublish(phase === "publishing");
	const hadProgressBarRef = useRef(false);
	const wasPublishingRef = useRef(false);
	const isPublishingPhase = phase === "publishing";
	if (isPublishingPhase && !wasPublishingRef.current) hadProgressBarRef.current = false;
	wasPublishingRef.current = isPublishingPhase;
	if (isPublishingPhase && isLong) hadProgressBarRef.current = true;
	const hadProgressBar = hadProgressBarRef.current;

	const view: PublishActionView =
		phase === "publishing" && !isLong
			? "loading"
			: phase === "completed" && !hadProgressBar
				? "completed-fast"
				: phase;
	const isContextVisible = isStateContextVisible && view !== "loading" && view !== "completed-fast";
	const percentText = usePercentText(percent, phase !== "idle");
	const canCancel = view === "publishing" && publish.cancellable && !isCancelling;
	const fill = useProgressFill(isBarView(view), percent);
	const transferHint = view === "publishing" ? publishTransferHint(displayProgress, totalBytes) : "";
	const mainLabel =
		phase === "idle"
			? t("git.publish.to-publish")
			: phase === "cancelled"
				? t("git.publish.progress.cancelled")
				: phase === "completed"
					? t("git.publish.progress.completed")
					: view === "loading"
						? `${t("git.publish.progress.publishing")}…`
						: t("git.publish.progress.publishing");

	return (
		<DisabledReason disabled={isDisabled && phase === "idle"} reason={disabledReason}>
			<ProgressButton
				action={{ label: mainLabel, disabled: isDisabled || phase !== "idle", onClick: onPublish }}
				cancel={{
					isSlotShown: isContextVisible,
					isAvailable: canCancel,
					label: t("git.publish.progress.cancel"),
					onCancel: () => void cancel(),
				}}
				className="data-[idle-disabled=true]:opacity-50"
				content={(contrast) => (
					<PublishActionContent
						contrast={contrast}
						fileCount={fileCount}
						percent={percentText}
						phase={view}
						progress={displayProgress}
					/>
				)}
				data-idle-disabled={isDisabled && phase === "idle"}
				data-phase={phase}
				fill={fill}
				percent={percent}
				progressLabel={fill.isBar ? t("git.publish.progress.publishing") : undefined}
				testIdPrefix="publish"
			>
				<PublishTransferHint hint={transferHint} />
			</ProgressButton>
		</DisabledReason>
	);
};
