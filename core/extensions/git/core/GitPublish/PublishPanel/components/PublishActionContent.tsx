import { formatBytes } from "@core-ui/utils/formatBytes";
import type { PublishProgressDescription } from "@ext/git/core/GitPublish/logic/describePublishProgress";
import t from "@ext/localization/locale/translate";
import { Counter } from "@ui-kit/Counter";
import { Icon } from "@ui-kit/Icon";
import { ProgressButtonState } from "@ui-kit/ProgressButton";
import { TextOverflowTooltip } from "@ui-kit/Tooltip";
import { type MotionValue, motion, type Transition } from "motion/react";
import type { PublishActionPhase } from "./usePublishActionState";

export type PublishActionView = PublishActionPhase | "loading" | "completed-fast";

type PublishActionContentProps = {
	fileCount: number;
	phase: PublishActionView;
	progress: PublishProgressDescription | null;
	percent: MotionValue<string>;
	contrast?: boolean;
};

const LINE_CLASS_NAME = "flex w-full min-w-0 items-center justify-between gap-2";
const ROW_CLASS_NAME = "justify-start gap-2 pl-3";
const STATE_SHOWN = { opacity: 1 };
const STATE_HIDDEN = { opacity: 0 };
const STATE_TRANSITION: Transition = { duration: 0.18, ease: [0.22, 1, 0.36, 1] };

const omitRepeatedUnit = (transferred: string, total: string): string => {
	const unitStart = transferred.lastIndexOf(" ");
	if (unitStart < 0) return transferred;

	const unit = transferred.slice(unitStart);
	return total.endsWith(unit) ? transferred.slice(0, unitStart) : transferred;
};

/** The volume sent of the whole push and the time left, for the tooltip of the button; empty while neither is known. */
export const publishTransferHint = (progress: PublishProgressDescription | null, totalBytes: number): string => {
	const total = progress?.total || (totalBytes > 0 ? formatBytes(totalBytes, 1) : "");
	const transferred = progress?.transferred || "0";
	const amount = total
		? t("git.publish.progress.transfer", { transferred: omitRepeatedUnit(transferred, total), total })
		: "";
	return [amount, progress?.eta ?? ""].filter(Boolean).join(" · ");
};

export const PublishActionContent = ({
	fileCount,
	phase,
	progress,
	percent,
	contrast = false,
}: PublishActionContentProps) => {
	const speed = progress?.speed ?? "";

	return (
		<div aria-hidden={contrast ? "true" : undefined} className="absolute inset-0" data-testid="publish-copy">
			<ProgressButtonState className="gap-2 text-sm font-medium" visible={phase === "idle"}>
				<span>{t("git.publish.to-publish")}</span>
				{fileCount > 0 && (
					<Counter className="tabular-nums p-0 min-w-0" variant="text">
						{fileCount}
					</Counter>
				)}
			</ProgressButtonState>

			<ProgressButtonState className="gap-2 text-sm font-medium" visible={phase === "loading"}>
				<Icon className="animate-spin motion-reduce:animate-none" icon="loader-circle" />
				<span>{`${t("git.publish.progress.publishing")}…`}</span>
			</ProgressButtonState>

			<ProgressButtonState className={`${ROW_CLASS_NAME} pr-10`} visible={phase === "publishing"}>
				<TextOverflowTooltip className="min-w-0 text-sm font-semibold">
					{t("git.publish.progress.publishing")}
				</TextOverflowTooltip>
				<motion.span className="shrink-0 text-sm font-semibold tabular-nums" data-testid="publish-copy-percent">
					{percent}
				</motion.span>
				<motion.span
					animate={speed ? STATE_SHOWN : STATE_HIDDEN}
					aria-hidden={!speed}
					className="shrink-0 whitespace-nowrap text-xs font-normal tabular-nums"
					data-testid="publish-copy-transfer"
					initial={false}
					transition={STATE_TRANSITION}
				>
					<span className="opacity-70">{speed}</span>
				</motion.span>
			</ProgressButtonState>

			<ProgressButtonState className="flex-col" visible={phase === "cancelled"}>
				<div className={`${LINE_CLASS_NAME} shrink-0 text-sm font-semibold leading-4`}>
					<TextOverflowTooltip>{t("git.publish.progress.cancelled")}</TextOverflowTooltip>
				</div>
				<div className={`${LINE_CLASS_NAME} h-3 shrink-0 text-xs font-normal leading-3 opacity-70`}>
					<TextOverflowTooltip>{t("git.publish.progress.cancelled-details")}</TextOverflowTooltip>
				</div>
			</ProgressButtonState>

			<ProgressButtonState className={ROW_CLASS_NAME} visible={phase === "completed"}>
				<TextOverflowTooltip className="min-w-0 text-sm font-semibold">
					{t("git.publish.progress.completed")}
				</TextOverflowTooltip>
				<span className="shrink-0 text-sm font-semibold tabular-nums">100%</span>
				{speed && (
					<span className="shrink-0 whitespace-nowrap text-xs font-normal opacity-70 tabular-nums">
						{speed}
					</span>
				)}
			</ProgressButtonState>

			<ProgressButtonState className="gap-2 text-sm font-medium" visible={phase === "completed-fast"}>
				<span>{t("git.publish.progress.completed")}</span>
			</ProgressButtonState>
		</div>
	);
};
