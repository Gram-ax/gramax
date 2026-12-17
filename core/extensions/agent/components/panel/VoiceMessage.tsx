import { useWidthObserver } from "@core-ui/hooks/useWidthObserver";
import { cn } from "@core-ui/utils/cn";
import { useVoicePlayback } from "@ext/agent/components/hooks/useVoicePlayback";
import type { VoiceAttachment } from "@ext/agent/components/utils/attachment";
import { resamplePeaks } from "@ext/agent/components/utils/audioPeaks";
import t, { type TranslationKey } from "@ext/localization/locale/translate";
import { IconButton } from "@ui-kit/Button";
import { Slider, SliderThumb } from "@ui-kit/Slider";
import { Tooltip, TooltipContent, TooltipTrigger } from "@ui-kit/Tooltip";
import type { AnimatedIconProps } from "lucide-animated-icons/core";
import { forwardRef, useState } from "react";

const BAR_WIDTH = 2;
const BAR_STEP = 4;
const WAVEFORM_HEIGHT = 24;
const MIN_BAR_HEIGHT = 2;

const toBarsPath = (peaks: number[]): string =>
	peaks
		.map((peak, index) => {
			const height = Math.max(MIN_BAR_HEIGHT, peak * WAVEFORM_HEIGHT);
			const x = index * BAR_STEP + BAR_WIDTH / 2;
			const halfStroke = BAR_WIDTH / 2;
			const y1 = (WAVEFORM_HEIGHT - height) / 2 + halfStroke;
			const y2 = (WAVEFORM_HEIGHT + height) / 2 - halfStroke;
			return `M${x} ${y1}V${y2}`;
		})
		.join("");

const TranscribeIcon = forwardRef<SVGSVGElement, AnimatedIconProps>(
	({ className, height = 24, strokeWidth = 1.75, style, viewBox = "0 0 24 24", width = 24 }, ref) => (
		<svg
			aria-hidden="true"
			className={className}
			fill="none"
			height={height}
			ref={ref}
			stroke="currentColor"
			strokeLinecap="round"
			strokeLinejoin="round"
			strokeWidth={strokeWidth}
			style={style}
			viewBox={viewBox}
			width={width}
		>
			<path d="M1.5 12h8.5M7 8.5l3 3.5-3 3.5" />
			<path d="m12.5 18 4.1-11.7a.5.5 0 0 1 .9 0L21.6 18" />
			<path d="M14.1 14h5.9" />
		</svg>
	),
);
TranscribeIcon.displayName = "TranscribeIcon";

export const formatDuration = (seconds: number): string => {
	const total = Math.floor(seconds);
	return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
};

type VoiceWaveformProps = {
	peaks: number[];
	currentTime: number;
	duration: number;
	disabled: boolean;
	onSeek: (seconds: number) => void;
};

const useBarCount = () => {
	const [barCount, setBarCount] = useState(0);
	const ref = useWidthObserver((width) => setBarCount(Math.floor((width + BAR_STEP - BAR_WIDTH) / BAR_STEP)));
	return { ref, barCount };
};

const VoiceWaveform = ({ peaks, currentTime, duration, disabled, onSeek }: VoiceWaveformProps) => {
	const { ref, barCount } = useBarCount();
	const path = toBarsPath(resamplePeaks(peaks, barCount));
	const pathWidth = Math.max(0, barCount * BAR_STEP - (BAR_STEP - BAR_WIDTH));
	const progress = duration ? Math.min(1, currentTime / duration) : 0;
	const max = Math.max(1, Math.round(duration));

	return (
		<Slider
			className="h-6 min-w-0 flex-1 aria-[disabled=false]:cursor-pointer"
			disabled={disabled || duration <= 0}
			max={max}
			onValueChange={([position]) => onSeek((position / max) * duration)}
			ref={ref}
			value={[progress * max]}
		>
			<svg
				aria-hidden
				className="pointer-events-none h-6"
				style={{ width: pathWidth }}
				viewBox={`0 0 ${pathWidth} ${WAVEFORM_HEIGHT}`}
			>
				<path
					className="stroke-current text-zinc-300 dark:text-zinc-700"
					d={path}
					fill="none"
					strokeLinecap="round"
					strokeWidth={BAR_WIDTH}
				/>
				<path
					className="stroke-current text-muted"
					d={path}
					fill="none"
					strokeLinecap="round"
					strokeWidth={BAR_WIDTH}
					style={{ clipPath: `inset(0 ${100 - progress * 100}% 0 0)` }}
				/>
			</svg>
			<SliderThumb
				aria-label={t("agent.dictation.position")}
				aria-valuetext={formatDuration(currentTime)}
				className="pointer-events-none opacity-0 focus-visible:opacity-100"
			/>
		</Slider>
	);
};

export type VoiceTranscriptStatus = "none" | "loading" | "done";

type VoiceTranscript = { status: VoiceTranscriptStatus; onClick: () => void };

const TRANSCRIPT_LABELS: Record<VoiceTranscriptStatus, TranslationKey> = {
	none: "agent.dictation.transcribe",
	loading: "agent.dictation.transcribing",
	done: "agent.dictation.keep-text-only",
};

const PILL_BUTTON_CLASS = "size-7 shrink-0 rounded-full p-0 hover:bg-primary-fg/[0.07] lg:hover:bg-primary-fg/[0.07]";

const VoiceTranscriptButton = ({ status, onClick }: VoiceTranscript) => {
	const label = t(TRANSCRIPT_LABELS[status]);
	const loading = status === "loading";

	return (
		<Tooltip>
			<TooltipTrigger asChild>
				<IconButton
					aria-label={label}
					className={cn(PILL_BUTTON_CLASS, "text-primary-fg", status === "done" && "bg-primary-fg/[0.07]")}
					disabled={loading}
					icon={loading ? "loader-circle" : TranscribeIcon}
					iconClassName={cn(loading ? "size-4 animate-spin" : "size-[18px]")}
					onClick={onClick}
					size="xs"
					variant="ghost"
				/>
			</TooltipTrigger>
			<TooltipContent>{label}</TooltipContent>
		</Tooltip>
	);
};

type Props = {
	attachment: VoiceAttachment;
	className: string;
	onRemove?: () => void;
	transcript?: VoiceTranscript;
};

export const VoiceMessage = ({ attachment, className, onRemove, transcript }: Props) => {
	const { playing, currentTime, toggle, seek, ready, loading, failed } = useVoicePlayback(attachment);
	const { peaks, duration } = attachment.voice;
	const hasActions = Boolean(transcript || onRemove);

	return (
		<div
			className={cn(
				"flex h-9 max-w-full items-center gap-1 rounded-full bg-status-neutral-bg pl-1",
				hasActions ? "pr-1" : "pr-3",
				className,
			)}
		>
			<IconButton
				aria-label={playing ? t("agent.dictation.pause") : t("agent.dictation.play")}
				className={cn(PILL_BUTTON_CLASS, "text-primary-fg")}
				disabled={loading}
				icon={loading ? "loader-circle" : playing ? "pause" : "play"}
				iconClassName={cn("size-4", loading ? "animate-spin" : "fill-current")}
				onClick={() => void toggle()}
				size="xs"
				title={failed ? t("agent.dictation.playback-failed") : undefined}
				variant="ghost"
			/>
			<VoiceWaveform
				currentTime={currentTime}
				disabled={!ready}
				duration={duration}
				onSeek={seek}
				peaks={peaks}
			/>
			<span className="ml-1 shrink-0 text-xs tabular-nums text-muted">
				{formatDuration(playing || currentTime ? currentTime : duration)}
			</span>
			{hasActions && (
				<div className="ml-1 flex shrink-0 items-center gap-0">
					{transcript && <VoiceTranscriptButton onClick={transcript.onClick} status={transcript.status} />}
					{onRemove && (
						<IconButton
							aria-label={t("agent.tooltips.remove-attachment")}
							className={cn(
								PILL_BUTTON_CLASS,
								"text-muted hover:text-primary-fg lg:hover:text-primary-fg",
							)}
							icon="x"
							iconClassName="size-4"
							onClick={onRemove}
							size="xs"
							variant="ghost"
						/>
					)}
				</div>
			)}
		</div>
	);
};
