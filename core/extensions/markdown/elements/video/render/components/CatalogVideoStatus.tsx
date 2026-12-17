import t from "@ext/localization/locale/translate";
import { BlockFrame } from "@ext/markdown/core/element/BlockFrame";
import { type VideoSize, videoBoxAspectRatio } from "@ext/markdown/elements/video/logic/videoSize";
import VideoDocsLink from "@ext/markdown/elements/video/render/components/VideoDocsLink";
import VideoPlayCircle from "@ext/markdown/elements/video/render/components/VideoPlayCircle";
import type { CatalogVideoState } from "@ext/markdown/elements/video/render/logic/useCatalogVideo";
import { CircleButton } from "@ui-kit/Button";
import { TextOverflowTooltip } from "@ui-kit/Tooltip";
import type { ReactNode } from "react";

interface CatalogVideoStatusProps {
	state: Exclude<CatalogVideoState, { status: "ready" | "resolving" }>;
	size: VideoSize | null;
	label: string;
	cover: string | null;
	onPlay: () => void;
	onRetry: () => void;
}

interface VideoStatusFrameProps {
	label: string;
	size: VideoSize | null;
	status: string;
	busy?: boolean;
	cover?: string | null;
	children?: ReactNode;
}

export const VideoStatusFrame = ({ label, size, status, busy, cover, children }: VideoStatusFrameProps) => (
	<BlockFrame asChild>
		<figure
			aria-busy={busy || undefined}
			aria-label={label}
			className="flex w-full flex-col items-center justify-center gap-3 rounded-sm border border-secondary-border bg-primary-bg bg-contain bg-center bg-no-repeat p-4"
			data-video-status={status}
			style={{ aspectRatio: videoBoxAspectRatio(size), backgroundImage: cover ? `url("${cover}")` : undefined }}
		>
			{children}
		</figure>
	</BlockFrame>
);

export const VideoFileName = ({ label }: { label: string }) => (
	<TextOverflowTooltip className="text-sm text-secondary-fg">{label}</TextOverflowTooltip>
);

export const StatusMessage = ({ text }: { text: string }) => (
	<p className="text-center text-sm text-secondary-fg">{text}</p>
);

interface VideoStatusErrorProps {
	text: string;
	onRetry?: () => void;
	docs?: boolean;
}

const VideoStatusError = ({ text, onRetry, docs }: VideoStatusErrorProps) => {
	return (
		<>
			{onRetry && <CircleButton aria-label={t("editor.video.retry")} icon="rotate-ccw" onClick={onRetry} />}
			<p className="max-w-full rounded-2xl bg-primary-bg px-3 py-1.5 text-center text-sm text-secondary-fg">
				<span>{text}</span>
				{docs && (
					<>
						{" "}
						<VideoDocsLink />
					</>
				)}
			</p>
		</>
	);
};

const preparingText = (state: CatalogVideoStatusProps["state"]): string | null => {
	if (state.status === "checking" || state.status === "preparing") return t("editor.video.preparing");
	if (state.status !== "preparing-stream") return null;
	return state.progress
		? t("editor.video.preparing-progress", { progress: state.progress })
		: t("editor.video.preparing");
};

const statusContent = ({ state, label, onPlay, onRetry }: CatalogVideoStatusProps): ReactNode => {
	switch (state.status) {
		case "idle":
		case "checking":
		case "preparing":
		case "preparing-stream":
			return <VideoPlayCircle onPlay={onPlay} preparing={preparingText(state)} />;
		case "denied":
			return <VideoStatusError text={t("editor.video.denied")} />;
		case "missing":
			return <VideoStatusError text={t("editor.video.not-found", { name: label })} />;
		case "unavailable":
			return state.retryInHomeStatus ? (
				<VideoStatusError text={t("widget-resource-unavailable")} />
			) : (
				<VideoStatusError onRetry={onRetry} text={t("editor.video.prepare-failed")} />
			);
		case "unsupported":
			return <VideoStatusError docs onRetry={onRetry} text={t("editor.video.playback-unsupported")} />;
		case "failed":
			return <VideoStatusError onRetry={onRetry} text={t("editor.video.playback-failed")} />;
	}
};

const CatalogVideoStatus = (props: CatalogVideoStatusProps) => (
	<VideoStatusFrame
		busy={preparingText(props.state) !== null}
		cover={props.cover}
		label={props.label}
		size={props.size}
		status={props.state.status}
	>
		{statusContent(props)}
	</VideoStatusFrame>
);

export default CatalogVideoStatus;
