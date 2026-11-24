import type { IconCode } from "@components/Atoms/Icon/LucideIcon";
import { cn } from "@core-ui/utils/cn";
import t from "@ext/localization/locale/translate";
import PlayerButton from "@ext/markdown/elements/video/render/components/player/PlayerButton";
import PlayerIcon from "@ext/markdown/elements/video/render/components/player/PlayerIcon";
import { PLAYER_MATERIAL } from "@ext/markdown/elements/video/render/components/player/playerMaterial";
import {
	canSetVolume,
	isMuted,
	readAudibleVolume,
	setVolume,
	VOLUME_EVENTS,
} from "@ext/markdown/elements/video/render/logic/player/mediaState";
import { nextVolume, sliderStep, VOLUME_STEP } from "@ext/markdown/elements/video/render/logic/player/playerShortcuts";
import useHoverPopover from "@ext/markdown/elements/video/render/logic/player/useHoverPopover";
import useMediaValue from "@ext/markdown/elements/video/render/logic/player/useMediaValue";
import { useVideoPlayer } from "@ext/markdown/elements/video/render/logic/player/VideoPlayerContext";
import { Popover, PopoverAnchor, PopoverContent } from "@ui-kit/Popover";
import { Slider, SliderRange, SliderThumb, SliderTrack } from "@ui-kit/Slider";
import { type KeyboardEvent, useState } from "react";

const volumeIcon = (volume: number): IconCode => {
	if (volume === 0) return "volume-x";
	return volume < 0.5 ? "volume-1" : "volume-2";
};

const VolumeSlider = ({ volume }: { volume: number }) => {
	const { video } = useVideoPlayer();

	const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
		const step = sliderStep(event.key, VOLUME_STEP);
		if (step === null) return;
		event.preventDefault();
		// From the element, not the render: two presses before a render would both step from the same value.
		setVolume(video, nextVolume(readAudibleVolume(video), step));
	};

	return (
		<Slider
			className="cursor-pointer data-[orientation=vertical]:h-24"
			max={1}
			min={0}
			onKeyDown={onKeyDown}
			onValueChange={([next]) => setVolume(video, next)}
			orientation="vertical"
			step={0.01}
			value={[volume]}
		>
			<SliderTrack className="bg-white/25 data-[orientation=vertical]:w-[3px]">
				<SliderRange className="bg-white" />
			</SliderTrack>
			<SliderThumb
				aria-label={t("editor.video.player.volume")}
				aria-valuetext={`${Math.round(volume * 100)}%`}
				className="size-2.5 border-0 bg-white shadow-none hover:shadow-none"
			/>
		</Slider>
	);
};

const VideoVolumeControl = () => {
	const { video, portal, hold } = useVideoPlayer();
	const volume = useMediaValue(video, VOLUME_EVENTS, readAudibleVolume);
	const muted = useMediaValue(video, VOLUME_EVENTS, isMuted);
	const [adjustable] = useState(canSetVolume);
	const popover = useHoverPopover((open) => hold("volume", open));

	return (
		<div className="hidden shrink-0 [@container_(min-width:20rem)]:flex">
			{/* Held by the pointer and the focus alone: Radix would close it on a press on the speaker, outside it. */}
			<Popover open={adjustable && popover.open}>
				<PopoverAnchor asChild>
					<PlayerButton
						{...popover.triggerProps}
						hotKey="M"
						label={muted ? t("editor.video.player.unmute") : t("editor.video.player.mute")}
						onClick={() => {
							video.muted = !muted;
						}}
						tooltipHidden={popover.open}
					>
						<PlayerIcon icon={volumeIcon(volume)} />
					</PlayerButton>
				</PopoverAnchor>
				<PopoverContent
					{...popover.contentProps}
					className={cn(
						"dark flex w-auto rounded-full border-0 px-2 py-3 shadow-glass-sm [@media(pointer:coarse)]:hidden",
						PLAYER_MATERIAL,
					)}
					data-player-controls
					onCloseAutoFocus={(event) => event.preventDefault()}
					onEscapeKeyDown={popover.close}
					onOpenAutoFocus={(event) => event.preventDefault()}
					portalContainer={portal}
					side="top"
					sideOffset={10}
				>
					<VolumeSlider volume={volume} />
				</PopoverContent>
			</Popover>
		</div>
	);
};

export default VideoVolumeControl;
