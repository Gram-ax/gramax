import { cn } from "@core-ui/utils/cn";
import { Button, IconButton } from "@ui-kit/Button";
import { MotionConfig, motion, type Transition } from "motion/react";
import { forwardRef, type HTMLAttributes, type ReactNode } from "react";
import type { ProgressFill } from "./useProgressFill";

const CANCEL_SLOT_WIDTH = 31;
const TRACK_TRANSITION: Transition = { duration: 0.26, ease: "easeOut" };
const CANCEL_SLIDE_TRANSITION: Transition = { duration: 0.22, ease: "easeOut" };

const shift = (percent: number): string => `translateX(${percent}%)`;
const cancelSlide = (isVisible: boolean): string => `translateX(${isVisible ? 0 : CANCEL_SLOT_WIDTH + 1}px)`;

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

export type ProgressButtonAction = {
	label: string;
	disabled: boolean;
	onClick?: () => void;
	type?: "button" | "submit";
	form?: string;
};

export type ProgressButtonCancel = {
	/** The slot takes its width in the button. */
	isSlotShown: boolean;
	/** The ✕ slides into the slot and can be pressed. */
	isAvailable: boolean;
	label: string;
	onCancel: () => void;
};

export type ProgressButtonProps = Omit<HTMLAttributes<HTMLDivElement>, "children" | "content"> & {
	/** `data-testid` of the parts: `<prefix>-action`, `-main`, `-context`, `-track`, `-fill`, `-rest`, `-filled`. */
	testIdPrefix: string;
	fill: ProgressFill;
	percent: number;
	/** The bar is announced as a progress bar only while this is set. */
	progressLabel?: string;
	/** The text of the button, drawn twice: over the track and, with `contrast`, over the fill. */
	content: (contrast: boolean) => ReactNode;
	action: ProgressButtonAction;
	cancel: ProgressButtonCancel;
	/** Layers over the text and under the main button, such as a tooltip area. */
	children?: ReactNode;
};

/** A primary button that turns into its own progress bar, with the cancel ✕ inside it. */
export const ProgressButton = forwardRef<HTMLDivElement, ProgressButtonProps>(
	({ testIdPrefix, fill, percent, progressLabel, content, action, cancel, children, className, ...props }, ref) => (
		<MotionConfig reducedMotion="user">
			<div
				{...props}
				className={cn(
					"relative flex h-9 w-full cursor-default select-none rounded-xl shadow-soft-sm",
					className,
				)}
				data-testid={`${testIdPrefix}-action`}
				ref={ref}
			>
				<span
					className="pointer-events-none absolute inset-0 overflow-hidden rounded-xl"
					{...(progressLabel && {
						role: "progressbar",
						"aria-label": progressLabel,
						"aria-valuemin": 0,
						"aria-valuemax": 100,
						"aria-valuenow": Math.round(percent),
					})}
				>
					<motion.span
						animate={{ opacity: fill.isBar ? 0 : 1 }}
						className="absolute inset-0 bg-primary-accent"
						data-testid={`${testIdPrefix}-track`}
						initial={false}
						transition={TRACK_TRANSITION}
					/>
					<motion.span
						animate={{ transform: `scaleX(${fill.filledPercent / 100})` }}
						className="absolute inset-0 origin-left bg-primary-accent"
						data-testid={`${testIdPrefix}-fill`}
						initial={false}
						transition={fill.transition}
					/>
				</span>
				<span className="pointer-events-none absolute inset-0 overflow-hidden rounded-xl">
					<ClippedText
						className="text-primary-fg"
						data-testid={`${testIdPrefix}-rest`}
						offset={fill.filledPercent}
						transition={fill.transition}
					>
						{content(false)}
					</ClippedText>
					<ClippedText
						className="text-primary-bg"
						data-testid={`${testIdPrefix}-filled`}
						offset={fill.filledPercent - 100}
						transition={fill.transition}
					>
						{content(true)}
					</ClippedText>
				</span>
				{children}
				<Button
					aria-label={action.label}
					className="h-full w-full rounded-xl !bg-transparent !p-0 !shadow-none enabled:hover:!bg-white/10 disabled:cursor-default disabled:opacity-100"
					containerClassName="relative h-full min-w-0 flex-1"
					data-testid={`${testIdPrefix}-main`}
					disabled={action.disabled}
					form={action.form}
					onClick={action.onClick}
					size="md"
					type={action.type ?? "button"}
					variant="primary"
				/>
				<div
					className="relative flex h-full shrink-0 items-center overflow-hidden"
					style={{ width: cancel.isSlotShown ? CANCEL_SLOT_WIDTH : 0 }}
				>
					<motion.div
						animate={{ transform: cancelSlide(cancel.isAvailable) }}
						className="flex shrink-0"
						initial={false}
						transition={CANCEL_SLIDE_TRANSITION}
					>
						<IconButton
							aria-hidden={!cancel.isAvailable}
							aria-label={cancel.label}
							className="pointer-events-none !size-7 shrink-0 !rounded-lg !p-0 !shadow-none disabled:!opacity-100 aria-[hidden=false]:pointer-events-auto aria-[hidden=false]:disabled:pointer-events-none"
							data-testid={`${testIdPrefix}-context`}
							disabled={!cancel.isAvailable}
							icon="x"
							onClick={cancel.onCancel}
							size="md"
							tabIndex={cancel.isAvailable ? 0 : -1}
							type="button"
							variant="outline"
						/>
					</motion.div>
				</div>
				{/* Over the fill, not a border of the button: a border would sit outside the fill and leave a gap at the corners. */}
				<span className="pointer-events-none absolute inset-0 rounded-xl border border-primary-border" />
			</div>
		</MotionConfig>
	),
);
