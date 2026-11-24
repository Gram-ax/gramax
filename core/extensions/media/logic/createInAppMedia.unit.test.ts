/** @jest-environment node */
import type { LfsObjectFile } from "@ext/git/core/GitCommands/model/GitCommandsModel";
import { addEvent, Level } from "@ext/loggers/opentelemetry";
import { createInAppMedia, type InAppMedia } from "@ext/media/logic/createInAppMedia";
import type { LfsRemote } from "@ext/media/stream";

jest.mock("@ext/loggers/opentelemetry", () => ({
	...jest.requireActual("@ext/loggers/opentelemetry"),
	addEvent: jest.fn(),
}));

const MB = 1024 * 1024;
const SIZE = 20 * MB + 12_345;
const VIDEO = Uint8Array.from({ length: SIZE }, (_, i) => (i * 31 + (i >> 11)) % 251);
const OID = "6e35e4c2e7ab5b2b1a6f3ef4b8c7d6a5e4f3c2b1a0918273645546372819a0b1";
const OBJECT = { oid: OID, size: SIZE, mime: "video/mp4" as const };
const BATCH_URL = "https://gitlab.example/gx/test/docs.git/info/lfs/objects/batch";
const HREF = "https://gitlab.example/gx/test/docs.git/gitlab-lfs/objects/obj";
const REMOTE: LfsRemote = { batchUrl: BATCH_URL, headers: { Authorization: "Basic desktop" } };
const OBJECT_PATH = "/repos/docs/.git/lfs/objects/6e/35/obj";
const FILE_PATH = "/data/workspace/docs/clip.mp4";

const createDesktop = async (options: { range: boolean; batchStatus?: number; hrefStatus?: number }) => {
	const reads: (string | null)[] = [];
	const fetch = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
		const request = new Request(input, init);
		if (request.url === BATCH_URL) {
			if (options.batchStatus) return new Response(null, { status: options.batchStatus });
			if (request.headers.get("authorization") !== "Basic desktop") return new Response(null, { status: 401 });
			return Response.json({ objects: [{ ...OBJECT, actions: { download: { href: HREF } } }] });
		}
		if (request.url !== HREF) return new Response(null, { status: 404 });
		const range = request.headers.get("range");
		reads.push(range);
		if (options.hrefStatus) return new Response(null, { status: options.hrefStatus });
		const match = options.range && range ? /^bytes=(\d+)-(\d+)$/.exec(range) : null;
		if (!match) return new Response(VIDEO, { status: 200 });
		const start = Number(match[1]);
		const end = Math.min(Number(match[2]), SIZE - 1);
		return new Response(VIDEO.slice(start, end + 1), {
			status: 206,
			headers: { "Content-Range": `bytes ${start}-${end}/${SIZE}` },
		});
	};

	const fileReads: [number, number][] = [];
	const disk = { deleted: false };
	const readFileRange = async (path: string, start: number, end: number) => {
		if (path !== OBJECT_PATH && path !== FILE_PATH) throw new Error(`unexpected read of ${path}`);
		if (disk.deleted) throw new Error("ENOENT");
		fileReads.push([start, end]);
		return VIDEO.slice(start, end + 1);
	};

	let handle: (request: Request) => Promise<Response>;
	const media: InAppMedia = await createInAppMedia({
		fetch,
		readFileRange,
		urlOf: (path) => `gx-media://localhost/${path}`,
		serve: async (handler) => {
			handle = handler;
		},
		log: () => undefined,
	});

	const lfsObjectFile = jest.fn(async (): Promise<LfsObjectFile> => ({ oid: OID, size: SIZE, path: OBJECT_PATH }));
	const player = (url: string, range?: string) =>
		handle(new Request(url, { headers: range ? { Range: range } : {} }));
	return { media, reads, fileReads, disk, lfsObjectFile, player };
};

const bytesOf = async (response: Response) => new Uint8Array(await response.arrayBuffer());

const waitForStatus = async (desktop: Awaited<ReturnType<typeof createDesktop>>, statusUrl: string) => {
	for (let attempt = 0; attempt < 100; attempt++) {
		const status = await (await desktop.player(statusUrl)).json();
		if (status.state !== "preparing") return status;
		await new Promise((resolve) => setTimeout(resolve, 5));
	}
	throw new Error("the object was never prepared");
};

const streamUrl = async (desktop: Awaited<ReturnType<typeof createDesktop>>) => {
	const source = await desktop.media.stream(REMOTE, OBJECT, desktop.lfsObjectFile);
	if (source.kind !== "ticket") throw new Error(`no ticket: ${source.kind}`);
	return source;
};

describe("the desktop's media module", () => {
	it("gives the player a link under the app's protocol, without credentials", async () => {
		const desktop = await createDesktop({ range: true });
		const source = await streamUrl(desktop);

		expect(source.url).toMatch(/^gx-media:\/\/localhost\/v\/[\w-]+\.[\w-]+$/);
		expect(source.statusUrl).toBe(`${source.url}/status`);
		expect(source.prepareOnPlay).toBe(false);
		const payload = source.url.split("/v/")[1].split(".")[0];
		const fields = JSON.parse(Buffer.from(payload, "base64url").toString());
		expect(fields).toEqual([
			"m1",
			expect.stringMatching(/^~h\./),
			OID,
			SIZE,
			"video/mp4",
			expect.any(Number),
			null,
		]);
		expect(await (await desktop.player(source.statusUrl)).json()).toEqual({ state: "ready" });
	});

	it("streams the bytes a player asks for from a host that answers Range", async () => {
		const desktop = await createDesktop({ range: true });
		const { url } = await streamUrl(desktop);

		const response = await desktop.player(url, "bytes=15000000-15000099");

		expect(response.status).toBe(206);
		expect(response.headers.get("Content-Range")).toBe(`bytes 15000000-15000099/${SIZE}`);
		expect(await bytesOf(response)).toEqual(VIDEO.slice(15_000_000, 15_000_100));
		expect(desktop.lfsObjectFile).not.toHaveBeenCalled();
	});

	it("answers the small requests WebKit sends a window at a time from memory", async () => {
		const desktop = await createDesktop({ range: true });
		const { url } = await streamUrl(desktop);

		for (let request = 0; request < 550; request++) {
			const start = (request * 37_000) % (SIZE - 20_000);
			const response = await desktop.player(url, `bytes=${start}-${start + 19_999}`);
			const [, from, to] = /^bytes (\d+)-(\d+)\//.exec(response.headers.get("Content-Range"));
			expect(Number(from)).toBe(start);
			const expected = Buffer.from(VIDEO.subarray(start, Number(to) + 1));
			expect(Buffer.from(await bytesOf(response)).equals(expected)).toBe(true);
		}

		const windows = desktop.reads.filter((range) => range !== "bytes=0-0");
		expect(windows.length).toBeLessThanOrEqual(Math.ceil(SIZE / (8 * MB)) + 1);
	});

	it("never answers more than a window, so the protocol holds little in memory", async () => {
		const desktop = await createDesktop({ range: true });
		const { url } = await streamUrl(desktop);

		const response = await desktop.player(url, "bytes=0-");

		expect(response.headers.get("Content-Range")).toBe(`bytes 0-${8 * MB - 1}/${SIZE}`);
		expect((await bytesOf(response)).byteLength).toBe(8 * MB);
	});

	it("has git pull the object of a host without Range and reads ranges from its file", async () => {
		const desktop = await createDesktop({ range: false });
		const { url, statusUrl } = await streamUrl(desktop);

		expect(await waitForStatus(desktop, statusUrl)).toEqual({ state: "ready" });

		const response = await desktop.player(url, "bytes=10000000-10000099");
		expect(response.status).toBe(206);
		expect(response.headers.get("Content-Range")).toBe(`bytes 10000000-10000099/${SIZE}`);
		expect(await bytesOf(response)).toEqual(VIDEO.slice(10_000_000, 10_000_100));

		const tail = await desktop.player(url, `bytes=${SIZE - 10}-`);
		expect(await bytesOf(tail)).toEqual(VIDEO.slice(SIZE - 10));

		expect(desktop.lfsObjectFile).toHaveBeenCalledTimes(1);
		expect(desktop.fileReads).toContainEqual([10_000_000, 10_000_099]);
		expect(desktop.reads.every((range) => range === "bytes=0-0")).toBe(true);
	});

	it("leaves a host without Range for the reader's play: issuing the link pulls nothing", async () => {
		const desktop = await createDesktop({ range: false });

		const source = await streamUrl(desktop);

		expect(source.prepareOnPlay).toBe(true);
		expect(desktop.lfsObjectFile).not.toHaveBeenCalled();
		expect(desktop.reads.every((range) => range === "bytes=0-0")).toBe(true);
	});

	it("shows the first frame of an object git has already pulled for the player", async () => {
		const desktop = await createDesktop({ range: false });
		await waitForStatus(desktop, (await streamUrl(desktop)).statusUrl);

		expect((await streamUrl(desktop)).prepareOnPlay).toBe(false);
		expect(desktop.lfsObjectFile).toHaveBeenCalledTimes(1);
	});

	it("leaves the object for the reader's play when the host's answer to Range is unknown", async () => {
		const desktop = await createDesktop({ range: true, hrefStatus: 500 });

		expect((await streamUrl(desktop)).prepareOnPlay).toBe(true);
		expect(desktop.lfsObjectFile).not.toHaveBeenCalled();
	});

	it("asks git again for an object whose file went away", async () => {
		const desktop = await createDesktop({ range: false });
		const { url, statusUrl } = await streamUrl(desktop);
		await waitForStatus(desktop, statusUrl);
		desktop.disk.deleted = true;

		await expect((await desktop.player(url, "bytes=0-99")).arrayBuffer()).rejects.toThrow();
		desktop.disk.deleted = false;

		expect(await waitForStatus(desktop, statusUrl)).toEqual({ state: "ready" });
		expect(desktop.lfsObjectFile).toHaveBeenCalledTimes(2);
		expect(await bytesOf(await desktop.player(url, "bytes=0-99"))).toEqual(VIDEO.slice(0, 100));
	});

	it("answers a request without Range with the first window, not the whole video", async () => {
		const desktop = await createDesktop({ range: true });
		const { url } = await streamUrl(desktop);

		const response = await desktop.player(url);

		expect(response.status).toBe(206);
		expect(response.headers.get("Content-Range")).toBe(`bytes 0-${8 * MB - 1}/${SIZE}`);
	});

	it("reports an object git could not pull", async () => {
		const desktop = await createDesktop({ range: false });
		desktop.lfsObjectFile.mockResolvedValue(null);
		const { statusUrl } = await streamUrl(desktop);

		let response: Response;
		for (let attempt = 0; attempt < 100; attempt++) {
			response = await desktop.player(statusUrl);
			if (response.status !== 200) break;
			await new Promise((resolve) => setTimeout(resolve, 5));
		}
		expect(response.status).toBe(502);
		expect(await response.json()).toEqual({ state: "error", code: "upstream" });
	});

	it.each([403, 401, 500])(
		"lets git pull the file whole when the host answers the batch with %i",
		async (batchStatus) => {
			const desktop = await createDesktop({ range: true, batchStatus });
			expect(await desktop.media.stream(REMOTE, OBJECT, desktop.lfsObjectFile)).toEqual({ kind: "download" });
		},
	);
});

describe("a video file on the desktop's own disk", () => {
	const fileUrl = async (desktop: Awaited<ReturnType<typeof createDesktop>>, size = async () => SIZE) => {
		const source = desktop.media.file({ path: FILE_PATH, size, mime: "video/mp4" });
		if (source.kind !== "file") throw new Error(`no file link: ${source.kind}`);
		return source.url;
	};

	it("gets a link under the app's protocol that does not show its path, the same each time", async () => {
		const desktop = await createDesktop({ range: true });
		const url = await fileUrl(desktop);

		expect(url).toMatch(/^gx-media:\/\/localhost\/f\/[\w-]+$/);
		expect(url).not.toContain("clip");
		expect(await fileUrl(desktop)).toBe(url);
	});

	it("is read by the ranges the player asks for, a window at most, with no LFS or host involved", async () => {
		const desktop = await createDesktop({ range: true });
		const url = await fileUrl(desktop);

		const part = await desktop.player(url, "bytes=15000000-15000099");
		expect(part.status).toBe(206);
		expect(part.headers.get("Content-Range")).toBe(`bytes 15000000-15000099/${SIZE}`);
		expect(part.headers.get("Content-Type")).toBe("video/mp4");
		expect(await bytesOf(part)).toEqual(VIDEO.slice(15_000_000, 15_000_100));

		const first = await desktop.player(url);
		expect(first.headers.get("Content-Range")).toBe(`bytes 0-${8 * MB - 1}/${SIZE}`);
		expect((await bytesOf(first)).byteLength).toBe(8 * MB);

		const tail = await desktop.player(url, `bytes=${SIZE - 10}-`);
		expect(await bytesOf(tail)).toEqual(VIDEO.slice(SIZE - 10));

		expect(desktop.fileReads).toEqual([
			[15_000_000, 15_000_099],
			[0, 8 * MB - 1],
			[SIZE - 10, SIZE - 1],
		]);
		expect(desktop.reads).toEqual([]);
		expect(desktop.lfsObjectFile).not.toHaveBeenCalled();
	});

	it("tells its size by the file as it is now, so a replaced file is not cut at the old size", async () => {
		const desktop = await createDesktop({ range: true });
		let size = SIZE - 1000;
		const url = await fileUrl(desktop, async () => size);
		size = SIZE;

		const response = await desktop.player(url, `bytes=${SIZE - 10}-`);

		expect(response.headers.get("Content-Range")).toBe(`bytes ${SIZE - 10}-${SIZE - 1}/${SIZE}`);
	});

	it("answers a range past its end with 416, and a file gone or unknown with 404", async () => {
		const desktop = await createDesktop({ range: true });
		const url = await fileUrl(desktop);

		const past = await desktop.player(url, `bytes=${SIZE}-`);
		expect(past.status).toBe(416);
		expect(past.headers.get("Content-Range")).toBe(`bytes */${SIZE}`);

		desktop.disk.deleted = true;
		expect((await desktop.player(url, "bytes=0-99")).status).toBe(404);
		expect(addEvent).toHaveBeenCalledWith("read-failed", Level.Important, { error: "Error: ENOENT" });
		expect((await desktop.player("gx-media://localhost/f/unknown", "bytes=0-99")).status).toBe(404);
	});
});
