import t from "@ext/localization/locale/translate";
import CatalogVideoStatus from "@ext/markdown/elements/video/render/components/CatalogVideoStatus";
import VideoPlayer from "@ext/markdown/elements/video/render/components/player/VideoPlayer";
import { getVideoResizerClassName } from "@ext/markdown/elements/video/render/components/videoComponentStyles";
import type { CatalogVideoState } from "@ext/markdown/elements/video/render/logic/useCatalogVideo";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { type RefObject, useEffect, useMemo, useRef, useState } from "react";

// video.js's sample clip: 46 s of H.264/AAC at 960×400, served with CORS, as the player's `crossOrigin` needs.
const CLIP = "https://vjs.zencdn.net/v/oceans.mp4";
const CLIP_COVER = "https://vjs.zencdn.net/v/oceans.png";
// `withPreviewFrame` spelled out: its module pulls the catalog's request stack, which this build cannot load.
const CLIP_FIRST_FRAME = `${CLIP}#t=0.1`;
const CLIP_SIZE = { width: 960, height: 400 };
const VERTICAL_SIZE = { width: 1080, height: 1920 };
const NAME = "oceans.mp4";

type StageState = "paused" | "playing" | "buffering" | "pip" | "preparing" | "failed";

interface PlayerStageProps {
	state: StageState;
	cover: boolean;
	vertical: boolean;
	width: number;
}

// A source that never gets a byte: a started video waits for data for as long as the story is open.
const useStalledSource = (wanted: boolean) => {
	const url = useMemo(() => (wanted ? URL.createObjectURL(new MediaSource()) : null), [wanted]);
	useEffect(() => () => url && URL.revokeObjectURL(url), [url]);
	return url;
};

// The browser starts sound only after a gesture; without one the story starts the video muted.
const useStartedPlayback = (wanted: boolean) => {
	const frame = useRef<HTMLDivElement>(null);
	useEffect(() => {
		const video = frame.current?.querySelector("video");
		if (!wanted || !video) return;
		video.play().catch(() => {
			video.muted = true;
			return video.play();
		});
	}, [wanted]);
	return frame;
};

const PIP_FRAME_S = 12;

// The browser opens no window here: the story tells the player it moved to one, and back when asked.
const useStagedPictureInPicture = (frame: RefObject<HTMLDivElement | null>, wanted: boolean) => {
	useEffect(() => {
		const video = frame.current?.querySelector("video");
		if (!wanted || !video) return;
		const enter = () => video.dispatchEvent(new Event("enterpictureinpicture"));
		const exit = document.exitPictureInPicture;
		document.exitPictureInPicture = async () => {
			video.dispatchEvent(new Event("leavepictureinpicture"));
		};
		video.addEventListener("seeked", enter, { once: true });
		const seek = () => {
			video.currentTime = PIP_FRAME_S;
		};
		if (video.readyState >= HTMLMediaElement.HAVE_METADATA) seek();
		else video.addEventListener("loadedmetadata", seek, { once: true });
		return () => {
			document.exitPictureInPicture = exit;
		};
	}, [frame, wanted]);
};

const catalogStatus = (state: StageState, retried: boolean) => {
	if (state === "preparing") return { status: "preparing" } satisfies CatalogVideoState;
	if (state === "failed" && !retried) return { status: "failed" } satisfies CatalogVideoState;
	return null;
};

const PlayerStage = ({ state, cover, vertical, width }: PlayerStageProps) => {
	const [retried, setRetried] = useState(false);
	const stalled = useStalledSource(state === "buffering");
	const source = stalled ?? (cover ? CLIP : CLIP_FIRST_FRAME);
	const frame = useStartedPlayback(state === "playing" || state === "buffering");
	useStagedPictureInPicture(frame, state === "pip");
	const size = vertical ? VERTICAL_SIZE : CLIP_SIZE;
	const coverUrl = cover ? CLIP_COVER : null;
	const status = catalogStatus(state, retried);

	return (
		<div className="p-2 sm:p-6" ref={frame} style={{ width: `min(${width + 48}px, 100vw - 2rem)` }}>
			<div className={vertical ? getVideoResizerClassName("vertical") : undefined}>
				{status ? (
					<CatalogVideoStatus
						cover={coverUrl}
						label={NAME}
						onPlay={() => {}}
						onRetry={() => setRetried(true)}
						size={size}
						state={status}
					/>
				) : (
					<VideoPlayer
						cover={coverUrl}
						label={t("editor.video.player.name", { name: NAME })}
						preload="metadata"
						size={size}
						url={source}
					/>
				)}
			</div>
		</div>
	);
};

/**
 * The player on a remote sample clip. `state` picks what it shows: a paused first frame, playback, playback that
 * waits for data (the ring, then «Подготовка видео» after 5 s), playback in a separate window, and the two states the catalog shows before and
 * instead of the player. The speed menu opens from «1×»; the theme and the language are in the toolbar.
 */
const meta = {
	title: "core/extensions/markdown/elements/video/render/player/VideoPlayer",
	component: PlayerStage,
	// A new state or source is a new mount: playback starts over, a retried error comes back.
	render: (args) => <PlayerStage key={`${args.state}-${args.cover}`} {...args} />,
	args: { state: "paused", cover: false, vertical: false, width: 720 },
	argTypes: {
		state: {
			control: "select",
			options: ["paused", "playing", "buffering", "pip", "preparing", "failed"] satisfies StageState[],
		},
		cover: { control: "boolean" },
		vertical: { control: "boolean" },
		width: { control: { type: "range", min: 280, max: 960, step: 8 } },
	},
} satisfies Meta<typeof PlayerStage>;

export default meta;

export const Default: StoryObj<typeof meta> = {};
