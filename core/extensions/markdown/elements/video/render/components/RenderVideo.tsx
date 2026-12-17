import { getExecutingEnvironment } from "@app/resolveModule/env";
import GifImage from "@components/Atoms/Image/GifImage";
import { classNames } from "@components/libs/classNames";
import t from "@ext/localization/locale/translate";
import { BlockFrame } from "@ext/markdown/core/element/BlockFrame";
import { BROWSER_VIDEO_EXTENSIONS } from "@ext/markdown/elements/video/logic/videoFormats";
import { videoBoxAspectRatio } from "@ext/markdown/elements/video/logic/videoSize";
import type { HTMLAttributes, ReactEventHandler } from "react";
import getInstagramEmbedUrl from "../../logic/getInstagramEmbedUrl";
import { getUrlFileExtension } from "../../logic/getUrlFileExtension";
import getYoutubeEmbedUrl, { getYoutubeVideoId } from "../../logic/getYoutubeEmbedUrl";
import previews from "./previews";

export type RenderVideoProps = {
	url: string;
	onLoad?: () => void;
	onError?: () => void;
	setIsError?: (isError: boolean) => void;
	setIsLoaded?: (isLoaded: boolean) => void;
};

type RenderVideoPropsWithoutLoad = Omit<RenderVideoProps, "onLoad" | "onError">;

export type PreviewVideoProps = Omit<RenderVideoProps, "onLoad" | "onError"> &
	HTMLAttributes<HTMLAnchorElement> & {
		previewUrl: string;
		onLoad: () => void;
	};

const agent = typeof window !== "undefined" && window.navigator?.userAgent;
const isCredentiallessUnsupported = getExecutingEnvironment() === "web" && !agent.includes("Chrome");

const rutubeUrlReplacer = (url: string): string => {
	if (url.includes("video/private")) return url.replace("video/private", "play/embed");
	return url.replace("video", "play/embed");
};

const isYoutubeUrl = (url: string): boolean => url.includes("youtube.com") || url.includes("youtu.be");

const supportedVideoFormats = [...BROWSER_VIDEO_EXTENSIONS, "ogg"];

const isVideoFormatSupported = (url: string): boolean => {
	const extension = getUrlFileExtension(url);

	return extension ? supportedVideoFormats.includes(extension) : false;
};

const SupportedVideoHostings: {
	[key: string]: (url: string, onLoad: () => void, onError: () => void) => JSX.Element;
} = {
	"youtube.com": (url, onLoad, onError) => <YoutubeVideo onError={onError} onLoad={onLoad} url={url} />,
	"youtu.be": (url, onLoad, onError) => <YoutubeVideo onError={onError} onLoad={onLoad} url={url} />,
	"drive.google.com": (url, onLoad, onError) => {
		return isCredentiallessUnsupported ? (
			<PreviewVideo onLoad={onLoad} previewUrl={previews.gdrive} url={url} />
		) : (
			<IFrameVideo onError={onError} onLoad={onLoad} url={url.replace("view", "preview")} />
		);
	},
	"mega.nz": (url, onLoad, onError) =>
		isCredentiallessUnsupported ? (
			<PreviewVideo onLoad={onLoad} previewUrl={previews.meganz} url={url} />
		) : (
			<IFrameVideo onError={onError} onLoad={onLoad} url={url.replace(`/file/`, `/embed/`)} />
		),
	"dropbox.com": (url, onLoad, onError) => {
		const processedUrl = url.replace(
			url.includes("?dl=0") ? "?dl=0" : "&dl=0",
			url.includes("?dl=0") ? "?raw=1" : "&raw=1",
		);

		return !isVideoFormatSupported(url) ? (
			<PreviewVideo onLoad={onLoad} previewUrl={previews.dropbox} url={url} />
		) : (
			<IFrameVideo onError={onError} onLoad={onLoad} url={processedUrl} />
		);
	},
	"rutube.ru": (url, onLoad, onError) =>
		isCredentiallessUnsupported ? (
			<PreviewVideo onLoad={onLoad} previewUrl={previews.rutube} url={url} />
		) : (
			<IFrameVideo onError={onError} onLoad={onLoad} url={rutubeUrlReplacer(url)} />
		),
	"instagram.com": (url, onLoad, onError) =>
		isCredentiallessUnsupported ? (
			<PreviewVideo onLoad={onLoad} previewUrl={previews.instagram} url={url} />
		) : (
			<IFrameVideo onError={onError} onLoad={onLoad} url={getInstagramEmbedUrl(url)} />
		),
	// "sharepoint.com": (link) => <VideoTag link={link.replace(/\?e=.*?$/, "?download=1")} />,
};

const YoutubeVideo = ({ url, onLoad, onError }: RenderVideoProps) => {
	const embedUrl = getYoutubeEmbedUrl(url, getExecutingEnvironment() === "tauri");
	if (!embedUrl) return <IFrameVideo onError={onError} onLoad={onLoad} url={url} />;

	if (isCredentiallessUnsupported) {
		const previewUrl = `https://img.youtube.com/vi/${getYoutubeVideoId(url)}/maxresdefault.jpg`;
		return <PreviewVideo onLoad={onLoad} previewUrl={previewUrl} url={url} />;
	}

	return <IFrameVideo onError={onError} onLoad={onLoad} url={embedUrl} />;
};

const PreviewVideo = ({ url, previewUrl, className, onLoad, ...props }: PreviewVideoProps) => {
	return (
		<a
			{...props}
			className={classNames("video-js relative inline h-fit w-fit", {}, [className])}
			href={url}
			rel="noreferrer"
			target="_blank"
		>
			<GifImage noplay onLoad={onLoad} src={previewUrl} />
		</a>
	);
};

export const IFrameVideo = ({ url, onLoad, onError }: RenderVideoProps) => {
	const props = {
		credentialless: "true",
		allow: "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope",
		allowFullScreen: true,
	};

	return (
		<BlockFrame asChild>
			<iframe
				className="video-js focus-pointer-events"
				onError={onError}
				onLoad={onLoad}
				src={url}
				style={{ border: "none" }}
				{...props}
			/>
		</BlockFrame>
	);
};

type RawVideoProps = Omit<RenderVideoProps, "onError"> & {
	onError?: ReactEventHandler<HTMLVideoElement>;
};

const RawVideo = ({ url, onLoad, onError }: RawVideoProps) => (
	<BlockFrame asChild>
		<video
			aria-label={t("editor.video.name")}
			className="video-js"
			controls
			crossOrigin="anonymous"
			data-setup="{}"
			onError={onError}
			onLoad={onLoad}
			onLoadedData={onLoad}
			preload="auto"
			src={url}
			// Under `auto` the video's own ratio takes the box once its metadata is in.
			style={{ aspectRatio: `auto ${videoBoxAspectRatio(null)}` }}
		/>
	</BlockFrame>
);

const RenderVideo = ({ url, setIsError, setIsLoaded }: RenderVideoPropsWithoutLoad) => {
	const onError = () => {
		setIsError(true);
	};

	const onLoad = () => {
		setIsLoaded(true);
	};

	if (typeof url !== "string") return;

	// In desktop a YouTube embed link still has to go through the proxy page (error 153)
	const isDesktopYoutube = getExecutingEnvironment() === "tauri" && isYoutubeUrl(url);
	if (url.includes("embed") && !isDesktopYoutube) return <IFrameVideo onError={onError} onLoad={onLoad} url={url} />;

	return (
		Object.entries(SupportedVideoHostings).find(([name]) => url.includes(name))?.[1](url, onLoad, onError) ?? (
			<RawVideo onError={onError} onLoad={onLoad} url={url} />
		)
	);
};

export default RenderVideo;
