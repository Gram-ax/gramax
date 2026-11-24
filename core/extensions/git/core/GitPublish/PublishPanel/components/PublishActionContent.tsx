import { cn } from "@core-ui/utils/cn";
import { formatBytes } from "@core-ui/utils/formatBytes";
import type { PublishProgressDescription } from "@ext/git/core/GitPublish/logic/describePublishProgress";
import t from "@ext/localization/locale/translate";
import { Counter } from "@ui-kit/Counter";
import { Icon } from "@ui-kit/Icon";
import { TextOverflowTooltip } from "@ui-kit/Tooltip";
import { type MotionValue, motion, type Transition } from "motion/react";
import type { ReactNode } from "react";
import type { PublishActionPhase } from "./usePublishActionState";

export type PublishActionView = PublishActionPhase | "loading";

type PublishActionContentProps = {
	fileCount: number;
	phase: PublishActionView;
	progress: PublishProgressDescription | null;
	percent: MotionValue<string>;
	contrast?: boolean;
};

export const CANCEL_SLIDE_TRANSITION: Transition = { duration: 0.22, ease: "easeOut" };

export const cancelSlide = (isVisible: boolean, offset: number): string => `translateX(${isVisible ? 0 : offset}px)`;

const STATE_CLASS_NAME =
	"pointer-events-auto absolute inset-0 flex items-center justify-center px-2 data-[visible=false]:pointer-events-none";
const STATE_SHOWN = { opacity: 1 };
const STATE_HIDDEN = { opacity: 0 };
const STATE_TRANSITION: Transition = { duration: 0.18, ease: [0.22, 1, 0.36, 1] };
const LINE_CLASS_NAME = "flex w-full min-w-0 items-center justify-between gap-2";
const ROW_CLASS_NAME = "justify-start gap-2 pl-3";

const omitRepeatedUnit = (transferred: string, total: string): string => {
	const unitStart = transferred.lastIndexOf(" ");
	if (unitStart < 0) return transferred;

	const unit = transferred.slice(unitStart);
	return total.endsWith(unit) ? transferred.slice(0, unitStart) : transferred;
};

const speedOf = (progress: PublishProgressDescription | null): string =>
	progress?.speed || t("git.clone.etc.bs").replace("{bs}", "0");

/** The volume sent of the whole push and the time left, for the tooltip of the button; empty while neither is known. */
export const publishTransferHint = (progress: PublishProgressDescription | null, totalBytes: number): string => {
	const total = progress?.total || (totalBytes > 0 ? formatBytes(totalBytes, 1) : "");
	const transferred = progress?.transferred || "0";
	const amount = total
		? t("git.publish.progress.transfer", { transferred: omitRepeatedUnit(transferred, total), total })
		: "";
	return [amount, progress?.eta ?? ""].filter(Boolean).join(" · ");
};

const StateLayer = ({ visible, className, children }: { visible: boolean; className: string; children: ReactNode }) => (
	<motion.div
		animate={visible ? STATE_SHOWN : STATE_HIDDEN}
		aria-hidden={!visible}
		className={cn(STATE_CLASS_NAME, className)}
		data-visible={visible}
		initial={false}
		transition={STATE_TRANSITION}
	>
		{children}
	</motion.div>
);

export const PublishActionContent = ({
	fileCount,
	phase,
	progress,
	percent,
	contrast = false,
}: PublishActionContentProps) => {
	return (
		<div aria-hidden={contrast ? "true" : undefined} className="absolute inset-0" data-testid="publish-copy">
			<StateLayer className="gap-2 text-sm font-medium" visible={phase === "idle"}>
				<span>{t("git.publish.to-publish")}</span>
				{fileCount > 0 && (
					<Counter className="rounded-full" size="sm" variant="secondary">
						{fileCount}
					</Counter>
				)}
			</StateLayer>

			<StateLayer className="gap-2 text-sm font-medium" visible={phase === "loading"}>
				<Icon className="animate-spin motion-reduce:animate-none" icon="loader-circle" />
				<span>{`${t("git.publish.progress.publishing")}…`}</span>
			</StateLayer>

			<StateLayer className={`${ROW_CLASS_NAME} pr-10`} visible={phase === "publishing"}>
				<TextOverflowTooltip className="min-w-0 text-sm font-semibold">
					{t("git.publish.progress.publishing")}
				</TextOverflowTooltip>
				<motion.span className="shrink-0 text-sm font-semibold tabular-nums" data-testid="publish-copy-percent">
					{percent}
				</motion.span>
				<span
					className="shrink-0 whitespace-nowrap text-xs font-normal opacity-70 tabular-nums"
					data-testid="publish-copy-transfer"
				>
					{speedOf(progress)}
				</span>
			</StateLayer>

			<StateLayer className="flex-col" visible={phase === "cancelled"}>
				<div className={`${LINE_CLASS_NAME} shrink-0 text-sm font-semibold leading-4`}>
					<TextOverflowTooltip>{t("git.publish.progress.cancelled")}</TextOverflowTooltip>
				</div>
				<div className={`${LINE_CLASS_NAME} h-3 shrink-0 text-xs font-normal leading-3 opacity-70`}>
					<TextOverflowTooltip>{t("git.publish.progress.cancelled-details")}</TextOverflowTooltip>
				</div>
			</StateLayer>

			<StateLayer className={ROW_CLASS_NAME} visible={phase === "completed"}>
				<TextOverflowTooltip className="min-w-0 text-sm font-semibold">
					{t("git.publish.progress.completed")}
				</TextOverflowTooltip>
				<span className="shrink-0 text-sm font-semibold tabular-nums">100%</span>
				<span className="shrink-0 whitespace-nowrap text-xs font-normal opacity-70 tabular-nums">
					{speedOf(progress)}
				</span>
			</StateLayer>
		</div>
	);
};
