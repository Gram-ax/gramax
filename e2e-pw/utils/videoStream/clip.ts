/**
 * The clip a streamed catalog video is made of: eight seconds of VP9, which every Chromium build decodes. Padded by
 * `padMp4`, its second half lies past bytes a player never needs, so a seek there asks for a range of its own.
 */
import { readFileSync } from "node:fs";
import { expect, type Locator } from "@playwright/test";
import { expectMetadata, expectPlaysPast, playMuted, type ServedRange, seekVideo } from "@utils/videoPlayer";

export const CLIP = readFileSync(new URL("./clip.mp4", import.meta.url));
export const MB = 1024 * 1024;
export const PADDING = 10 * MB;
const SEEK_TO = 0.75;

/** A stream ticket's link, on a portal or a git-proxy. */
export const STREAM_URL = /\/-\/media\/v\/[^/]+$/;

/**
 * Seeks into the second half before playing — while the player holds no more than the start of the file, so the seek
 * has to ask for bytes past the padding — and plays from there. Resolves what was served from the seek on.
 */
export const seekAndPlay = async (player: Locator, served: ServedRange[]) => {
	await expectMetadata(player);
	expect(await player.evaluate((video: HTMLVideoElement) => video.duration)).toBeCloseTo(8, 0);
	const beforeSeek = served.length;
	const landed = await seekVideo(player, SEEK_TO);
	await playMuted(player);
	await expectPlaysPast(player, landed + 0.3);
	return served.slice(beforeSeek);
};
