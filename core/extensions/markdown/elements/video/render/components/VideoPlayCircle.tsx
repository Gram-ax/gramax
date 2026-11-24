import { useAfterDelay } from "@core-ui/hooks/useAfterDelay";
import { cn } from "@core-ui/utils/cn";
import t from "@ext/localization/locale/translate";
import { PLAYER_MATERIAL } from "@ext/markdown/elements/video/render/components/player/playerMaterial";
import { CircleButton, SETTLE_TRANSITION } from "@ui-kit/Button";

const CAPTION_DELAY_MS = 5000;

interface VideoPlayCircleProps {
	onPlay: () => void;
	preparing: string | null;
	overVideo?: boolean;
}

const VideoPlayCircle = ({ onPlay, preparing, overVideo = false }: VideoPlayCircleProps) => {
	const busy = preparing !== null;
	const captionShown = useAfterDelay(busy, CAPTION_DELAY_MS);

	return (
		<div className="relative flex flex-col items-center">
			<CircleButton
				aria-label={t("editor.video.play")}
				busy={busy}
				className={cn(
					overVideo && [PLAYER_MATERIAL, "border-white/10 shadow-none hover:bg-black/55"],
					overVideo && "[@container_(max-width:24rem)]:size-11",
				)}
				icon="play"
				iconClassName={cn("ml-0.5", overVideo && "fill-current")}
				onClick={onPlay}
			/>
			<span aria-live="polite" className="sr-only">
				{preparing}
			</span>
			<span
				aria-hidden
				className={cn(
					"pointer-events-none absolute top-full mt-3 whitespace-nowrap rounded-full px-3 py-1",
					overVideo ? [PLAYER_MATERIAL, "text-xs"] : "bg-primary-bg text-sm text-secondary-fg shadow-sm",
					"transition-[transform,opacity]",
					SETTLE_TRANSITION,
					captionShown ? "translate-y-0 opacity-100" : "-translate-y-2 opacity-0",
				)}
			>
				{preparing}
			</span>
		</div>
	);
};

export default VideoPlayCircle;
