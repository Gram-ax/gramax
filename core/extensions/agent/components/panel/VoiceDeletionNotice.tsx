import { cn } from "@core-ui/utils/cn";
import { useUndoCountdown } from "@ext/agent/components/hooks/useUndoCountdown";
import t from "@ext/localization/locale/translate";
import { Button } from "@ui-kit/Button";
import { Icon } from "@ui-kit/Icon";
import { TextOverflowTooltip } from "@ui-kit/Tooltip";

export const VOICE_UNDO_WINDOW_MS = 3000;

type Props = {
	className: string;
	onUndo: () => void;
	onExpire: () => void;
};

const UndoProgressFill = ({ remainingMs }: { remainingMs: number }) => {
	const seconds = Math.ceil(remainingMs / 1000);
	const elapsedShare = 1 - remainingMs / VOICE_UNDO_WINDOW_MS;

	return (
		<span
			aria-label={t("agent.dictation.undo-countdown").replace("{{seconds}}", String(seconds))}
			aria-valuemax={100}
			aria-valuemin={0}
			aria-valuenow={Math.round(elapsedShare * 100)}
			className="pointer-events-none absolute inset-0 -z-10 origin-left bg-primary-fg/[0.06] transition-transform duration-100 ease-linear motion-reduce:transition-none"
			role="progressbar"
			style={{ transform: `scaleX(${elapsedShare})` }}
		/>
	);
};

export const VoiceDeletionNotice = ({ className, onUndo, onExpire }: Props) => {
	const { remainingMs, pauseWhileFocused } = useUndoCountdown(VOICE_UNDO_WINDOW_MS, onExpire);

	return (
		<div
			className={cn(
				"relative isolate flex h-9 max-w-full items-center gap-2 overflow-hidden rounded-full bg-status-neutral-bg pl-3 pr-1 text-primary-fg",
				className,
			)}
			{...pauseWhileFocused}
		>
			<UndoProgressFill remainingMs={remainingMs} />
			<Icon className="size-4 shrink-0 text-muted" icon="trash-2" />
			<span className="min-w-0 flex-1" role="status">
				<TextOverflowTooltip className="block text-sm">
					{t("agent.dictation.voice-deleted")}
				</TextOverflowTooltip>
			</span>
			<Button
				className="h-7 shrink-0 rounded-full bg-primary-fg/[0.07] px-3 font-medium hover:bg-primary-fg/[0.12] lg:hover:bg-primary-fg/[0.12]"
				onClick={onUndo}
				size="xs"
				variant="ghost"
			>
				{t("agent.dictation.undo-delete")}
			</Button>
		</div>
	);
};
