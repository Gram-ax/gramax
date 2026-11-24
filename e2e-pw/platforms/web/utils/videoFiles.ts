import { readFileSync, truncateSync, writeFileSync } from "node:fs";
import type { Locator } from "@playwright/test";

const clip = (name: string) => readFileSync(new URL(`../tests/editor/data/${name}`, import.meta.url));

export const WEBM = clip("clip.webm");
export const MP4 = clip("clip.mp4");
export const TEN_SECONDS = clip("clip-10s.webm");
export const VERTICAL = clip("clip-vertical.webm");
export const AV1 = clip("clip-av1.webm");
export const MOV = clip("clip.mov");
/** H.265 in a MOV tagged hvc1 and turned a quarter, as an iPhone keeps a portrait video. */
export const HEVC_MOV = clip("clip-hevc.mov");
/** What a catalog keeps for a video whose LFS object it never downloaded. */
export const LFS_POINTER = `version https://git-lfs.github.com/spec/v1\noid sha256:${"ab".repeat(32)}\nsize 1048576\n`;

export const LARGE_MP4_BYTES = 100 * 1024 * 1024;

/** The head of a valid MP4 of `LARGE_MP4_BYTES`: the clip and a `free` box whose zeros fill the rest. */
const largeMp4Head = () => {
	const free = Buffer.alloc(8);
	free.writeUInt32BE(LARGE_MP4_BYTES - MP4.byteLength);
	free.write("free", 4, "latin1");
	return Buffer.concat([MP4, free]);
};

/** The large MP4 on disk for a file picker to hand over by path; its padding is a sparse hole. */
export const writeLargeMp4 = (path: string) => {
	writeFileSync(path, largeMp4Head());
	truncateSync(path, LARGE_MP4_BYTES);
};

export type TransferredFile = { name: string; type: string; bytes: Buffer; size?: number };

export const MP4_FILE: TransferredFile = { name: "clip.mp4", type: "video/mp4", bytes: MP4 };

export const LARGE_MP4: TransferredFile = {
	name: "large.mp4",
	type: "video/mp4",
	bytes: largeMp4Head(),
	size: LARGE_MP4_BYTES,
};

/**
 * Hands files to the editor the way the browser does on a drop or a paste, with `data` riding along by its type. A
 * file with a `size` past its bytes is padded with zeros in the page, so a large file never crosses over whole.
 */
export const transferFiles = async (
	target: Locator,
	type: "drop" | "paste",
	files: TransferredFile[],
	data: Record<string, string> = {},
) => {
	const box = await target.boundingBox();
	await target.evaluate(
		(element, { type, files, data, x, y }) => {
			const transfer = new DataTransfer();
			for (const [format, value] of Object.entries(data)) transfer.setData(format, value);
			for (const file of files) {
				const padding = new Uint8Array(Math.max(0, (file.size ?? 0) - file.bytes.length));
				transfer.items.add(new File([new Uint8Array(file.bytes), padding], file.name, { type: file.type }));
			}
			const event =
				type === "drop"
					? new DragEvent("drop", {
							dataTransfer: transfer,
							clientX: x,
							clientY: y,
							bubbles: true,
							cancelable: true,
						})
					: new ClipboardEvent("paste", { clipboardData: transfer, bubbles: true, cancelable: true });
			element.dispatchEvent(event);
		},
		{
			type,
			files: files.map((file) => ({ ...file, bytes: Array.from(file.bytes) })),
			data,
			x: box.x + box.width / 2,
			y: box.y + box.height / 2,
		},
	);
};
