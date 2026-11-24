/** @jest-environment node */
import { readFileSync } from "node:fs";
import path from "node:path";
import { probeVideo, remuxToMp4 } from "@ext/markdown/elements/video/edit/logic/media/videoMedia";

const fixture = (name: string) => new Blob([readFileSync(path.join(__dirname, "fixtures", name))]);

describe("probeVideo", () => {
	test("a file with sound only has no video", async () => {
		expect(await probeVideo(fixture("audio-only.m4a"))).toBeNull();
	});

	test("a file of no known format cannot be read", async () => {
		const noise = new Uint8Array(4096).map((_, index) => (index * 31) % 256);

		await expect(probeVideo(new Blob([noise]))).rejects.toThrow();
	});

	test("a file cut short before its track list has no video", async () => {
		const cut = readFileSync(path.join(__dirname, "fixtures", "h264-aac.mov")).subarray(0, 1500);

		expect(await probeVideo(new Blob([cut]))).toBeNull();
	});
});

describe("remuxToMp4", () => {
	const file = (name: string) => new File([readFileSync(path.join(__dirname, "fixtures", name))], name);
	test("puts the index ahead of the frames, for a player that streams the file from its start", async () => {
		const bytes = new Uint8Array(await (await remuxToMp4(file("h264-aac.mov"))).arrayBuffer());
		const text = new TextDecoder("latin1").decode(bytes);

		expect(text.indexOf("moov")).toBeLessThan(text.indexOf("mdat"));
	});

	test("a file of no known format is not moved", async () => {
		await expect(remuxToMp4(new File([new Uint8Array(64)], "clip.mov"))).rejects.toThrow();
	});
});
