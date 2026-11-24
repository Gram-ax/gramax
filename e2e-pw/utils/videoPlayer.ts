import { expect, type Locator, type Page, type Response } from "@playwright/test";

/** The player of a catalog video with its controls; the box it stands in before it plays carries the file's bare name. */
export const videoPlayerFrame = (page: Page, file: string) =>
	page.getByRole("figure", { name: `Video player: ${file}`, exact: true });

/** The video element of a catalog video's player, for what the page reads off it. */
export const videoPlayer = (page: Page, file: string) => videoPlayerFrame(page, file).getByTestId("player-video");

export const readVideo = <T>(player: Locator, read: (video: HTMLVideoElement) => T) => player.evaluate(read);

export const expectMetadata = async (player: Locator) => {
	// Without the player on the page the probe below would wait out the action timeout on every try.
	await expect(player).toBeAttached();
	await expect
		.poll(
			() =>
				readVideo(player, (video) => ({
					error: video.error?.code ?? null,
					metadata: video.readyState >= video.HAVE_METADATA,
				})),
			{ message: "the video loads its metadata" },
		)
		.toEqual({ error: null, metadata: true });
};

/** A response to a `Range` request: the offset asked from, the status, and the bytes `Content-Range` says it holds. */
export type ServedRange = { asked: number; status: number; contentRange: string; start: number; end: number };

/** Every response to a `Range` request for a URL `matches` picks, as they come. */
export const recordRanges = (page: Page, matches: (url: string) => boolean) => {
	const served: ServedRange[] = [];
	page.on("response", (response: Response) => {
		const asked = /^bytes=(\d+)-/.exec(response.request().headers().range ?? "");
		if (!asked || !matches(response.url())) return;
		const contentRange = response.headers()["content-range"] ?? "";
		const [, start, end] = /^bytes (\d+)-(\d+)\/\d+$/.exec(contentRange) ?? [];
		served.push({
			asked: Number(asked[1]),
			status: response.status(),
			contentRange,
			start: Number(start),
			end: Number(end),
		});
	});
	return served;
};

/** Seeks to `fraction` of the video and resolves where the player landed. */
export const seekVideo = (player: Locator, fraction: number) =>
	player.evaluate(
		(video: HTMLVideoElement, to) =>
			new Promise<number>((seeked) => {
				video.addEventListener("seeked", () => seeked(video.currentTime), { once: true });
				video.currentTime = video.duration * to;
			}),
		fraction,
	);

/** Plays muted, as autoplay rules let a page start a video without a gesture. */
export const playMuted = (player: Locator) =>
	player.evaluate((video: HTMLVideoElement) => {
		video.muted = true;
		return video.play();
	});

export const expectPlaysPast = (player: Locator, time: number) =>
	expect
		.poll(
			() =>
				player.evaluate(
					(video: HTMLVideoElement, past) => ({
						error: video.error?.code ?? null,
						playing: video.currentTime > past,
					}),
					time,
				),
			{ message: `the video plays past ${time.toFixed(1)} s` },
		)
		.toEqual({ error: null, playing: true });

export const expectAnsweredAsAsked = (served: ServedRange[]) => {
	expect(served.length, "the player reads the file by ranges").toBeGreaterThan(0);
	for (const { asked, status, contentRange, start } of served)
		expect({ status, start }, `bytes=${asked}- is answered with ${contentRange}`).toEqual({
			status: 206,
			start: asked,
		});
};

export const sourceOf = (player: Locator) => readVideo(player, (video) => video.currentSrc);
