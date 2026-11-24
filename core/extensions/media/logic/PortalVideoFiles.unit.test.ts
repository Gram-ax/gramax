/** @jest-environment node */
import { createHash } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PortalVideoFiles, type PortalVideoPull } from "@ext/media/logic/PortalVideoFiles";
import { createConfiguredObjectStore } from "@ext/media/stream/node/fsObjectStore";

const bytes = (length: number, seed: number) =>
	Buffer.from(Uint8Array.from({ length }, (_, i) => (i * seed + 1) % 256));
const oidOf = (data: Buffer) => createHash("sha256").update(data).digest("hex");

let dir: string;

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "portal-video-files-"));
});

afterEach(async () => {
	await rm(dir, { recursive: true, force: true });
});

const portalFiles = async (maxBytes: number) => {
	const store = await createConfiguredObjectStore(
		{ cacheDir: join(dir, "store"), cacheMaxBytes: maxBytes },
		(error) => {
			throw error;
		},
	);
	return new PortalVideoFiles(store, { maxBytes, maxDownloads: 2, log: jest.fn(), detached: (work) => work() });
};

const pullOf = async (data: Buffer, name: string): Promise<PortalVideoPull> => {
	const path = join(dir, name);
	await writeFile(path, data);
	return {
		oid: oidOf(data),
		size: data.length,
		pull: async () => ({ oid: oidOf(data), size: data.length, path }),
		keepsGitCopy: true,
	};
};

describe("PortalVideoFiles", () => {
	it("hands over the object once its pull is done, waiting for it rather than asking again and again", async () => {
		const files = await portalFiles(1000);
		const data = bytes(100, 3);
		let finish: () => void;
		const held = new Promise<void>((resolve) => (finish = resolve));
		const pull = await pullOf(data, "a");
		const slow = {
			...pull,
			pull: jest.fn(async () => {
				await held;
				return pull.pull();
			}),
		};

		const pulled = files.whenPulled(slow, new AbortController().signal);
		finish();

		const result = await pulled;
		if (!("file" in result)) throw new Error(`not pulled: ${result.refused}`);
		expect(result.file.size).toBe(100);
		expect(slow.pull).toHaveBeenCalledTimes(1);
	});

	it("stops waiting for a pull once the one who waits for it goes away", async () => {
		const files = await portalFiles(1000);
		const pull = await pullOf(bytes(100, 3), "a");
		let fail: () => void;
		const failing = new Promise<null>((resolve) => (fail = () => resolve(null)));
		const endless = { ...pull, pull: () => failing };
		const leaving = new AbortController();

		const pulled = files.whenPulled(endless, leaving.signal);
		leaving.abort();

		expect(await pulled).toEqual({ refused: "aborted" });
		// The pull goes on without anyone waiting; its end closes the store's part file.
		fail();
		expect(await files.whenPulled(endless, new AbortController().signal)).toEqual({ refused: "upstream" });
	});

	it("tells that there is no room when the store is full of objects watched a moment ago", async () => {
		const files = await portalFiles(150);
		const first = await pullOf(bytes(100, 3), "a");
		expect("file" in (await files.whenPulled(first, new AbortController().signal))).toBe(true);

		const second = await pullOf(bytes(100, 5), "b");
		expect(await files.whenPulled(second, new AbortController().signal)).toEqual({ refused: "no_space" });
	});
});
