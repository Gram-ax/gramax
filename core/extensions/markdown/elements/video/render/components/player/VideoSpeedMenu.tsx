import t, { getCurrentLanguage } from "@ext/localization/locale/translate";
import PlayerButton from "@ext/markdown/elements/video/render/components/player/PlayerButton";
import { RATE_EVENTS, readPlaybackRate } from "@ext/markdown/elements/video/render/logic/player/mediaState";
import { formatPlaybackRate, PLAYBACK_RATES } from "@ext/markdown/elements/video/render/logic/player/playbackRates";
import useMediaValue from "@ext/markdown/elements/video/render/logic/player/useMediaValue";
import useMenuFocusReturn from "@ext/markdown/elements/video/render/logic/player/useMenuFocusReturn";
import { useVideoPlayer } from "@ext/markdown/elements/video/render/logic/player/VideoPlayerContext";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuLabel,
	DropdownMenuRadioGroup,
	DropdownMenuRadioItem,
	DropdownMenuTrigger,
} from "@ui-kit/Dropdown";

const VideoSpeedMenu = () => {
	const { video, portal, hold } = useVideoPlayer();
	const focusReturn = useMenuFocusReturn();
	const rate = useMediaValue(video, RATE_EVENTS, readPlaybackRate);
	const language = getCurrentLanguage();

	return (
		// The wrapper hides it: a global `[aria-haspopup="menu"]` rule overrides `hidden` on the trigger itself.
		<div className="hidden shrink-0 [@container_(min-width:24rem)]:flex">
			{/* Not modal: a modal menu takes the release of its opening press, and the editor answers that stray click by
			taking the focus back, which closes the menu at once. */}
			<DropdownMenu modal={false} onOpenChange={(open) => hold("menu", open)}>
				<DropdownMenuTrigger asChild>
					<PlayerButton
						className="min-w-9 text-xs font-medium tabular-nums"
						label={t("editor.video.player.speed")}
					>
						{formatPlaybackRate(rate, language)}
					</PlayerButton>
				</DropdownMenuTrigger>
				<DropdownMenuContent
					{...focusReturn}
					align="end"
					className="dark"
					data-player-controls
					portalContainer={portal}
					side="top"
					sideOffset={10}
				>
					<DropdownMenuLabel>{t("editor.video.player.speed")}</DropdownMenuLabel>
					<DropdownMenuRadioGroup
						onValueChange={(value) => {
							video.playbackRate = Number(value);
						}}
						value={String(rate)}
					>
						{PLAYBACK_RATES.map((option) => (
							<DropdownMenuRadioItem key={option} value={String(option)}>
								{formatPlaybackRate(option, language)}
							</DropdownMenuRadioItem>
						))}
					</DropdownMenuRadioGroup>
				</DropdownMenuContent>
			</DropdownMenu>
		</div>
	);
};

export default VideoSpeedMenu;
