import { useCatalogPropsStore } from "@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider";
import { extractCatalogName } from "@core-ui/utils/extractCatalogName";
import useIsLongPublish from "@ext/git/core/GitPublish/useIsLongPublish";
import usePublishProgress from "@ext/git/core/GitPublish/usePublishProgress";
import t from "@ext/localization/locale/translate";
import { Button, IconButton } from "@ui-kit/Button";
import { DisabledReason } from "@ui-kit/Tooltip";
import { MotionConfig, motion, type Transition } from "motion/react";
import type { ReactNode } from "react";
import {
	CANCEL_SLIDE_TRANSITION,
	cancelSlide,
	PublishActionContent,
	type PublishActionView,
	publishTransferHint,
} from "./PublishActionContent";
import { PublishTransferHint } from "./PublishTransferHint";
import { useCreepingPercent } from "./useCreepingPercent";
import { usePercentText } from "./usePercentText";
import { usePublishActionState } from "./usePublishActionState";
import { usePublishFill } from "./usePublishFill";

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
const CANCEL_SLOT_WIDTH = 31;
const TRACK_TRANSITION: Transition = { duration: 0.26, ease: "easeOut" };

const shift = (percent: number): string => `translateX(${percent}%)`;

type ClippedTextProps = {
	offset: number;
	transition: Transition;
	className: string;
	children: ReactNode;
	"data-testid": string;
};

// Two opposite translations instead of a clip-path: the compositor runs transforms in step with the fill while the main thread is busy.
const ClippedText = ({ offset, transition, className, children, "data-testid": testId }: ClippedTextProps) => (
	<motion.span
		animate={{ transform: shift(offset) }}
		className="absolute inset-0 overflow-hidden"
		data-testid={testId}
		initial={false}
		transition={transition}
	>
		<motion.span
			animate={{ transform: shift(-offset) }}
			className={`absolute inset-0 ${className}`}
			initial={false}
			transition={transition}
		>
			{children}
		</motion.span>
	</motion.span>
);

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
	const view: PublishActionView = phase === "publishing" && !isLong ? "loading" : phase;
	const isContextVisible = isStateContextVisible && view !== "loading";
	const percentText = usePercentText(percent, phase !== "idle");
	const canCancel = view === "publishing" && publish.cancellable && !isCancelling;
	const fill = usePublishFill(view, percent);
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
		<MotionConfig reducedMotion="user">
			<DisabledReason disabled={isDisabled && phase === "idle"} reason={disabledReason}>
				<div
					className="relative flex h-9 w-full cursor-default select-none rounded-xl shadow-soft-sm data-[idle-disabled=true]:opacity-50"
					data-idle-disabled={isDisabled && phase === "idle"}
					data-phase={phase}
					data-testid="publish-action"
				>
					<span
						aria-hidden={view !== "publishing"}
						aria-label={t("git.publish.progress.publishing")}
						aria-valuemax={100}
						aria-valuemin={0}
						aria-valuenow={Math.round(percent)}
						className="pointer-events-none absolute inset-0 overflow-hidden rounded-xl"
						role="progressbar"
					>
						<motion.span
							animate={{ opacity: fill.isBar ? 0 : 1 }}
							className="absolute inset-0 bg-primary-accent"
							data-testid="publish-track"
							initial={false}
							transition={TRACK_TRANSITION}
						/>
						<motion.span
							animate={{ transform: `scaleX(${fill.filledPercent / 100})` }}
							className="absolute inset-0 origin-left bg-primary-accent"
							data-testid="publish-fill"
							initial={false}
							transition={fill.transition}
						/>
					</span>
					<span className="pointer-events-none absolute inset-0 overflow-hidden rounded-xl">
						<ClippedText
							className="text-primary-fg"
							data-testid="publish-rest"
							offset={fill.filledPercent}
							transition={fill.transition}
						>
							<PublishActionContent
								fileCount={fileCount}
								percent={percentText}
								phase={view}
								progress={displayProgress}
							/>
						</ClippedText>
						<ClippedText
							className="text-primary-bg"
							data-testid="publish-filled"
							offset={fill.filledPercent - 100}
							transition={fill.transition}
						>
							<PublishActionContent
								contrast
								fileCount={fileCount}
								percent={percentText}
								phase={view}
								progress={displayProgress}
							/>
						</ClippedText>
					</span>
					<PublishTransferHint hint={transferHint} />
					<Button
						aria-label={mainLabel}
						className="h-full w-full rounded-xl !bg-transparent !p-0 !shadow-none enabled:hover:!bg-white/10 disabled:cursor-default disabled:opacity-100"
						containerClassName="relative h-full min-w-0 flex-1"
						data-testid="publish-main"
						disabled={isDisabled || phase !== "idle"}
						onClick={onPublish}
						size="md"
						type="button"
						variant="primary"
					/>
					<div
						className="relative flex h-full shrink-0 items-center overflow-hidden"
						style={{ width: isContextVisible ? CANCEL_SLOT_WIDTH : 0 }}
					>
						<motion.div
							animate={{ transform: cancelSlide(canCancel, CANCEL_SLOT_WIDTH + 1) }}
							className="flex shrink-0"
							initial={false}
							transition={CANCEL_SLIDE_TRANSITION}
						>
							<IconButton
								aria-hidden={!canCancel}
								aria-label={t("git.publish.progress.cancel")}
								className="pointer-events-none !size-7 shrink-0 !rounded-lg !p-0 !shadow-none disabled:!opacity-100 aria-[hidden=false]:pointer-events-auto aria-[hidden=false]:disabled:pointer-events-none"
								data-testid="publish-context"
								disabled={!canCancel}
								icon="x"
								onClick={() => void cancel()}
								size="md"
								tabIndex={canCancel ? 0 : -1}
								type="button"
								variant="outline"
							/>
						</motion.div>
					</div>
					{/* Over the fill, not a border of the button: a border would sit outside the fill and leave a gap at the corners. */}
					<span className="pointer-events-none absolute inset-0 rounded-xl border border-primary-border" />
				</div>
			</DisabledReason>
		</MotionConfig>
	);
};
