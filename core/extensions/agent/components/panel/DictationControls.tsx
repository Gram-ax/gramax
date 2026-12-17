import { cn } from "@core-ui/utils/cn";
import type { Dictation } from "@ext/agent/components/hooks/useDictation";
import { formatDuration } from "@ext/agent/components/panel/VoiceMessage";
import t from "@ext/localization/locale/translate";
import { IconButton } from "@ui-kit/Button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@ui-kit/Tooltip";
import { useEffect, useState } from "react";

type Props = {
	dictation: Dictation;
	disabled?: boolean;
};

const DictationButton = ({
	icon,
	label,
	onClick,
	disabled,
	iconClassName,
}: {
	icon: string;
	label: string;
	onClick: () => void;
	disabled?: boolean;
	iconClassName?: string;
}) => (
	<Tooltip>
		<TooltipTrigger asChild>
			<IconButton
				aria-label={label}
				className="size-7 rounded-lg p-0"
				disabled={disabled}
				icon={icon}
				iconClassName={cn("size-4", iconClassName)}
				onClick={onClick}
				size="xs"
				variant="ghost"
			/>
		</TooltipTrigger>
		<TooltipContent>{label}</TooltipContent>
	</Tooltip>
);

export const DictationCancelButton = ({ onCancel }: { onCancel: () => void }) => (
	<DictationButton icon="x" label={t("agent.dictation.cancel")} onClick={onCancel} />
);

const TIMER_TICK_MS = 1000;
const WARNING_SECONDS = 60;

const useElapsedSeconds = () => {
	const [elapsedSeconds, setElapsedSeconds] = useState(0);

	useEffect(() => {
		const startedAt = performance.now();
		const intervalId = setInterval(() => setElapsedSeconds((performance.now() - startedAt) / 1000), TIMER_TICK_MS);
		return () => clearInterval(intervalId);
	}, []);

	return elapsedSeconds;
};

const estimateSecondsLeft = (bytes: number, maxBytes: number, elapsedSeconds: number): number | null => {
	if (!bytes || !elapsedSeconds) return null;
	return (maxBytes - bytes) / (bytes / elapsedSeconds);
};

export const RecordingTimer = ({ bytes, maxBytes }: { bytes: number; maxBytes: number }) => {
	const elapsedSeconds = useElapsedSeconds();
	const secondsLeft = estimateSecondsLeft(bytes, maxBytes, elapsedSeconds);
	const stopsSoon = secondsLeft !== null && secondsLeft <= WARNING_SECONDS;

	return (
		<span
			aria-label={t("agent.dictation.recording-duration")}
			className={cn(
				"min-w-[34px] shrink-0 text-right text-xs tabular-nums text-muted",
				stopsSoon && "text-status-warning",
			)}
			role="timer"
		>
			{stopsSoon
				? t("agent.dictation.stops-in").replace("{{seconds}}", String(Math.max(0, Math.ceil(secondsLeft))))
				: formatDuration(elapsedSeconds)}
		</span>
	);
};

const DictationProgress = ({ label }: { label: string }) => (
	<IconButton
		aria-label={label}
		className="size-7 rounded-lg p-0"
		disabled
		icon="loader-circle"
		iconClassName="size-4 animate-spin"
		size="xs"
		variant="ghost"
	/>
);

export const DictationControls = ({ dictation, disabled }: Props) => {
	const { state, start, stop, unsavedRecording } = dictation;

	if (state === "recording") {
		return (
			<DictationButton
				icon="square"
				iconClassName="fill-current"
				label={t("agent.dictation.stop")}
				onClick={() => void stop()}
			/>
		);
	}

	if (state === "saving") return <DictationProgress label={t("agent.dictation.saving")} />;

	return (
		<DictationButton
			disabled={disabled || unsavedRecording || state === "starting"}
			icon="mic"
			label={t("agent.dictation.start")}
			onClick={() => void start()}
		/>
	);
};
