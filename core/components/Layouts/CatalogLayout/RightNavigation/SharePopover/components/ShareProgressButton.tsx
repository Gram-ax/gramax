import type { IconCode } from "@components/Atoms/Icon/LucideIcon";
import { usePercentText } from "@core-ui/hooks/usePercentText";
import { Icon } from "@ui-kit/Icon";
import { ProgressButton, ProgressButtonState, useProgressFill } from "@ui-kit/ProgressButton";
import { type MotionValue, motion } from "motion/react";

export type ShareProgressButtonView = "idle" | "progress" | "done";

const STATE_CLASS_NAME = "gap-2 text-sm font-medium";

const ShareProgressContent = ({
	view,
	idleIcon,
	idleLabel,
	progressLabel,
	doneLabel,
	percent,
	contrast,
}: {
	view: ShareProgressButtonView;
	idleIcon: IconCode;
	idleLabel: string;
	progressLabel: string;
	doneLabel?: string;
	percent: MotionValue<string>;
	contrast: boolean;
}) => (
	<div aria-hidden={contrast || undefined} className="absolute inset-0">
		<ProgressButtonState className={STATE_CLASS_NAME} visible={view === "idle"}>
			<Icon icon={idleIcon} />
			<span>{idleLabel}</span>
		</ProgressButtonState>
		<ProgressButtonState className={`${STATE_CLASS_NAME} justify-start pl-3 pr-10`} visible={view === "progress"}>
			<span>{progressLabel}</span>
			<motion.span className="tabular-nums">{percent}</motion.span>
		</ProgressButtonState>
		{doneLabel && (
			<ProgressButtonState className={STATE_CLASS_NAME} visible={view === "done"}>
				<Icon icon="check" />
				<span>{doneLabel}</span>
			</ProgressButtonState>
		)}
	</div>
);

export const ShareProgressButton = ({
	view,
	progress,
	idleIcon,
	idleLabel,
	idleDisabled = false,
	progressLabel,
	doneLabel,
	canCancel,
	cancelLabel,
	onCancel,
	onClick,
	form,
	testIdPrefix,
}: {
	view: ShareProgressButtonView;
	progress: number;
	idleIcon: IconCode;
	idleLabel: string;
	idleDisabled?: boolean;
	progressLabel: string;
	doneLabel?: string;
	canCancel: boolean;
	cancelLabel: string;
	onCancel: () => void;
	onClick?: () => void;
	form?: string;
	testIdPrefix: string;
}) => {
	const percent = usePercentText(progress, view === "progress");
	const fill = useProgressFill(view === "progress", progress);
	const actionLabel = view === "idle" ? idleLabel : view === "done" && doneLabel ? doneLabel : progressLabel;

	return (
		<ProgressButton
			action={{
				label: actionLabel,
				disabled: view === "progress" || (view === "idle" && idleDisabled),
				onClick,
				type: form ? "submit" : "button",
				form,
			}}
			cancel={{ isSlotShown: canCancel, isAvailable: canCancel, label: cancelLabel, onCancel }}
			className="data-[idle-disabled=true]:opacity-50"
			content={(contrast) => (
				<ShareProgressContent
					contrast={contrast}
					doneLabel={doneLabel}
					idleIcon={idleIcon}
					idleLabel={idleLabel}
					percent={percent}
					progressLabel={progressLabel}
					view={view}
				/>
			)}
			data-idle-disabled={view === "idle" && idleDisabled}
			fill={fill}
			percent={progress}
			progressLabel={view === "progress" ? progressLabel : undefined}
			testIdPrefix={testIdPrefix}
		/>
	);
};
