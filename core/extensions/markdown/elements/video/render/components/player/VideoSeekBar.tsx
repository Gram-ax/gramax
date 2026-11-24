import { cn } from "@core-ui/utils/cn";
import t from "@ext/localization/locale/translate";
import { PLAYER_MATERIAL, PLAYER_MOTION } from "@ext/markdown/elements/video/render/components/player/playerMaterial";
import {
	BUFFER_EVENTS,
	DURATION_EVENTS,
	readBufferedEnd,
	readCurrentTime,
	readDuration,
	TIME_EVENTS,
} from "@ext/markdown/elements/video/render/logic/player/mediaState";
import { SEEK_STEP_S, sliderStep } from "@ext/markdown/elements/video/render/logic/player/playerShortcuts";
import { formatVideoTime, seekBy } from "@ext/markdown/elements/video/render/logic/player/playerTime";
import useHoverTime from "@ext/markdown/elements/video/render/logic/player/useHoverTime";
import useMediaValue from "@ext/markdown/elements/video/render/logic/player/useMediaValue";
import useSeekScrub from "@ext/markdown/elements/video/render/logic/player/useSeekScrub";
import { useVideoPlayer } from "@ext/markdown/elements/video/render/logic/player/VideoPlayerContext";
import { Slider, SliderRange, SliderThumb, SliderTrack } from "@ui-kit/Slider";
import type { KeyboardEvent } from "react";

const percentOf = (time: number, duration: number) => `${(Math.min(time / duration, 1) * 100).toFixed(3)}%`;

const bubbleLeft = (time: number, duration: number) =>
	`clamp(1.25rem, ${percentOf(time, duration)}, calc(100% - 1.25rem))`;

const TIME_LABEL = "shrink-0 text-[11px] font-medium tabular-nums text-white/90";

const HoverTime = ({ time, duration }: { time: number; duration: number }) => (
	<span
		aria-hidden
		className={cn(
			"pointer-events-none absolute bottom-full mb-2.5 -translate-x-1/2 whitespace-nowrap rounded-md px-1.5 py-0.5",
			"text-[11px] font-medium tabular-nums",
			PLAYER_MATERIAL,
		)}
		style={{ left: bubbleLeft(time, duration) }}
	>
		{formatVideoTime(time, duration)}
	</span>
);

const VideoSeekBar = () => {
	const { video } = useVideoPlayer();
	const current = useMediaValue(video, TIME_EVENTS, readCurrentTime);
	const duration = useMediaValue(video, DURATION_EVENTS, readDuration);
	const loaded = useMediaValue(video, BUFFER_EVENTS, readBufferedEnd);
	const scrub = useSeekScrub();
	const hover = useHoverTime(duration);
	const ready = Number.isFinite(duration) && duration > 0;
	const time = scrub.time ?? current;

	const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
		const step = sliderStep(event.key, SEEK_STEP_S);
		if (step === null || !ready) return;
		event.preventDefault();
		scrub.move(seekBy(video.currentTime, step, duration));
	};

	return (
		<div className="flex min-w-0 flex-1 items-center gap-2 px-1">
			<span className={TIME_LABEL}>{formatVideoTime(time, duration)}</span>
			<Slider
				className={cn(
					"group/seek h-6 min-w-0 flex-1 cursor-pointer data-[disabled]:cursor-default",
					"[@media(pointer:coarse)]:h-8",
				)}
				data-scrubbing={scrub.time !== null || undefined}
				data-testid="video-seek"
				disabled={!ready}
				max={ready ? duration : 1}
				min={0}
				onKeyDown={onKeyDown}
				onLostPointerCapture={scrub.end}
				onPointerDown={scrub.begin}
				onPointerLeave={hover.onPointerLeave}
				onPointerMove={hover.onPointerMove}
				onValueChange={([next]) => scrub.move(next)}
				step={0.01}
				value={[ready ? Math.min(time, duration) : 0]}
			>
				<SliderTrack
					className={cn(
						"bg-white/25 transition-[height]",
						PLAYER_MOTION,
						"data-[orientation=horizontal]:h-1 group-data-[scrubbing]/seek:data-[orientation=horizontal]:h-1.5",
						"[@media(hover:hover)]:group-hover/seek:data-[orientation=horizontal]:h-1.5",
					)}
				>
					{ready && (
						<span
							className="absolute inset-y-0 left-0 bg-white/30"
							style={{ width: percentOf(loaded, duration) }}
						/>
					)}
					<SliderRange className="bg-white" />
				</SliderTrack>
				<SliderThumb
					aria-label={t("editor.video.player.seek")}
					aria-valuetext={t("editor.video.player.position", {
						current: formatVideoTime(time, duration),
						total: formatVideoTime(duration),
					})}
					className={cn(
						"size-2.5 scale-0 border-0 bg-white shadow-none transition-transform hover:shadow-none",
						PLAYER_MOTION,
						"focus-visible:scale-100 group-data-[scrubbing]/seek:scale-100 [@media(hover:hover)]:group-hover/seek:scale-100",
					)}
				/>
				{ready && hover.time !== null && <HoverTime duration={duration} time={hover.time} />}
			</Slider>
			<span className={TIME_LABEL}>{formatVideoTime(duration)}</span>
		</div>
	);
};

export default VideoSeekBar;
