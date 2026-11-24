/** @jest-environment node */
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import until from "../test/until";
import type { MediaStreamConfig } from "./config";
import { basicAuthorization, type LfsRemote } from "./lfs";
import { clientAddress } from "./limits";
import { createMediaStream, type MediaLog, type MediaStream, type MediaStreamHost } from "./MediaStream";
import { createFsObjectStore } from "./node/fsObjectStore";
import type { MediaObjectCache } from "./objects";
import { RemoteVault } from "./remotes";

const SIZE = 1000;
const WINDOW = 100;
const VIDEO = Uint8Array.from({ length: SIZE }, (_, i) => (i * 7) % 251);
const BATCH_URL = "https://git.example/gx/test/docs.git/info/lfs/objects/batch";
const HREF = "https://git.example/gx/test/docs.git/gitlab-lfs/objects/obj";
const STORAGE = "https://s3.example/bucket/obj?X-Amz-Signature=x";
const REMOTE: LfsRemote = {
	batchUrl: BATCH_URL,
	headers: { Authorization: basicAuthorization("git", "service-token") },
};

const CONFIG: MediaStreamConfig = {
	ticketTtlSeconds: 1800,
	windowBytes: WINDOW,
	windowCacheBytes: 10 * WINDOW,
	streamsPerTicket: 4,
	streamsPerClient: 8,
	trustedProxyHops: 0,
	cacheMaxBytes: 10 * SIZE,
	maxDownloads: 2,
};

type HrefMode = "range" | "no-range" | "redirect" | "stalled" | "stale-once" | "short" | "silent";

let OID: string;
let lfs: ReturnType<typeof createLfs>;
let cacheDir: string;

const createLfs = () => {
	const state = {
		mode: "range" as HrefMode,
		batchError: null as null | { code: number },
		batchStatus: 200,
		batches: 0,
		reads: [] as { url: string; range: string | null; authorization: string | null; flavor: string | null }[],
		actionHeader: { Authorization: "Basic lfs-action" } as Record<string, string>,
		aborted: 0,
		staleServed: false,
		wholeObjectGate: Promise.resolve(),
	};

	const chunked = (bytes: Uint8Array, signal?: AbortSignal, stall = false) => {
		let offset = 0;
		return new ReadableStream<Uint8Array>({
			pull(controller) {
				if (signal?.aborted) return;
				if (stall && offset > 0)
					return new Promise<void>((_, reject) =>
						signal?.addEventListener("abort", () => {
							state.aborted++;
							reject(signal.reason);
						}),
					);
				if (offset >= bytes.length) return controller.close();
				controller.enqueue(bytes.slice(offset, offset + 37));
				offset += 37;
			},
		});
	};

	const serve = (request: Request, signal: AbortSignal | undefined, honourRange: boolean) => {
		const header = request.headers.get("range");
		const match = honourRange && header ? /^bytes=(\d+)-(\d*)$/.exec(header) : null;
		if (!match)
			return new Response(chunked(VIDEO, signal), { status: 200, headers: { "Content-Length": String(SIZE) } });
		const start = Number(match[1]);
		const asked = Math.min(match[2] ? Number(match[2]) : SIZE - 1, SIZE - 1);
		const end = state.mode === "short" ? Math.min(asked, start + 49) : asked;
		if (start >= SIZE) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${SIZE}` } });
		return new Response(chunked(VIDEO.slice(start, end + 1), signal, state.mode === "stalled"), {
			status: 206,
			headers: { "Content-Range": `bytes ${start}-${end}/${SIZE}`, "Content-Length": String(end - start + 1) },
		});
	};

	const fetch = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
		const request = new Request(input, init);
		const url = request.url;
		if (url === BATCH_URL) {
			state.batches++;
			if (state.batchStatus !== 200) return new Response(null, { status: state.batchStatus });
			const object = state.batchError
				? { oid: OID, size: SIZE, error: state.batchError }
				: {
						oid: OID,
						size: SIZE,
						actions: { download: { href: HREF, header: state.actionHeader } },
					};
			return Response.json({ objects: [object] });
		}

		state.reads.push({
			url,
			range: request.headers.get("range"),
			authorization: request.headers.get("authorization"),
			flavor: request.headers.get("metadata-flavor"),
		});
		if (url === STORAGE) return serve(request, init?.signal, true);
		if (url !== HREF) return new Response(null, { status: 404 });
		switch (state.mode) {
			case "redirect":
				return new Response(null, { status: 302, headers: { Location: STORAGE } });
			case "no-range":
				if (!request.headers.has("range")) await state.wholeObjectGate;
				return serve(request, init?.signal, false);
			case "silent":
				return new Promise((_, reject) =>
					init?.signal?.addEventListener("abort", () => {
						state.aborted++;
						reject(init.signal.reason);
					}),
				);
			case "stale-once":
				if (!state.staleServed) {
					state.staleServed = true;
					return new Response(null, { status: 403 });
				}
				return serve(request, init?.signal, true);
			default:
				return serve(request, init?.signal, true);
		}
	};

	return {
		state,
		fetch,
		hrefReads: () => state.reads.filter((read) => read.url === HREF && read.range !== "bytes=0-0"),
	};
};

const bytesOf = async (response: Response) => new Uint8Array(await response.arrayBuffer());

const createStream = async (
	options: { host?: MediaStreamHost; config?: Partial<MediaStreamConfig>; now?: () => number; log?: MediaLog } = {},
) =>
	createMediaStream({
		host: options.host ?? {},
		config: { ...CONFIG, ...options.config },
		store: await createFsObjectStore({ dir: cacheDir, maxBytes: CONFIG.cacheMaxBytes }),
		fetch: lfs.fetch,
		now: options.now,
		log: options.log,
	});

const ticketPath = async (media: MediaStream): Promise<string> => {
	const issued = await media.issue({ remote: REMOTE }, { oid: OID, size: SIZE, mime: "video/mp4" });
	if (issued.kind !== "issued") throw new Error(`ticket refused: ${issued.status}`);
	return `v/${issued.ticket}`;
};

const get = (media: MediaStream, path: string, headers: Record<string, string> = {}, client = "1.2.3.4") =>
	media.handle(new Request(`https://media.example/-/media/${path}`, { headers }), path, client);

beforeAll(async () => {
	OID = Buffer.from(await crypto.subtle.digest("SHA-256", VIDEO)).toString("hex");
});

beforeEach(async () => {
	lfs = createLfs();
	cacheDir = await mkdtemp(join(tmpdir(), "media-stream-"));
});

afterEach(async () => {
	await rm(cacheDir, { recursive: true, force: true });
});

describe("MediaStream with a host that answers Range", () => {
	it("answers the first range with a window of the right bytes and media headers", async () => {
		const media = await createStream();
		const response = await get(media, await ticketPath(media), { Range: "bytes=0-" });

		expect(response.status).toBe(206);
		expect(response.headers.get("Content-Range")).toBe(`bytes 0-${WINDOW - 1}/${SIZE}`);
		expect(response.headers.get("Content-Length")).toBe(String(WINDOW));
		expect(response.headers.get("Content-Type")).toBe("video/mp4");
		expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff");
		expect(response.headers.get("Content-Security-Policy")).toBe("sandbox; default-src 'none'");
		expect(response.headers.get("Accept-Ranges")).toBe("bytes");
		expect(response.headers.get("ETag")).toBe(`"${OID}"`);
		expect(await bytesOf(response)).toEqual(VIDEO.slice(0, WINDOW));
		expect(lfs.hrefReads().map((read) => read.range)).toEqual([`bytes=0-${WINDOW - 1}`]);
	});

	it("answers small ranges inside a window from memory", async () => {
		const media = await createStream();
		const path = await ticketPath(media);
		await bytesOf(await get(media, path, { Range: "bytes=0-1" }));

		for (const [start, end] of [
			[2, 9],
			[40, 79],
			[90, 99],
		]) {
			const response = await get(media, path, { Range: `bytes=${start}-${end}` });
			expect(response.status).toBe(206);
			expect(response.headers.get("Content-Range")).toBe(`bytes ${start}-${end}/${SIZE}`);
			expect(await bytesOf(response)).toEqual(VIDEO.slice(start, end + 1));
		}
		expect(lfs.hrefReads()).toHaveLength(1);
	});

	it.each([
		["bytes=950-", 950, 999],
		["bytes=-10", 990, 999],
		["bytes=500-549", 500, 549],
	])("answers %s with the bytes asked for", async (range, start, end) => {
		const media = await createStream();
		const response = await get(media, await ticketPath(media), { Range: range });
		expect(response.status).toBe(206);
		expect(response.headers.get("Content-Range")).toBe(`bytes ${start}-${end}/${SIZE}`);
		expect(await bytesOf(response)).toEqual(VIDEO.slice(start, end + 1));
	});

	it.each(["bytes=1000-", "bytes=-0"])(
		"refuses %s, which no byte of the object satisfies, with 416",
		async (range) => {
			const media = await createStream();
			const response = await get(media, await ticketPath(media), { Range: range });
			expect(response.status).toBe(416);
			expect(response.headers.get("Content-Range")).toBe(`bytes */${SIZE}`);
		},
	);

	it.each([undefined, "bytes=0-1,5-6", "items=0-1", "bytes=9-5"])(
		"answers a request whose Range is %s with the first window, never with the whole object",
		async (range) => {
			const media = await createStream();
			const response = await get(media, await ticketPath(media), range ? { Range: range } : {});
			expect(response.status).toBe(206);
			expect(response.headers.get("Content-Range")).toBe(`bytes 0-${WINDOW - 1}/${SIZE}`);
			expect(await bytesOf(response)).toEqual(VIDEO.slice(0, WINDOW));
		},
	);

	it("answers 503 when another window would not fit the memory budget", async () => {
		lfs.state.mode = "stalled";
		const log = jest.fn();
		const media = await createStream({ config: { windowCacheBytes: WINDOW }, log });
		const path = await ticketPath(media);
		const first = await get(media, path, { Range: "bytes=0-" });
		const second = await get(media, path, { Range: "bytes=500-" });
		expect(second.status).toBe(503);
		expect(second.headers.get("Retry-After")).toBe("2");
		expect(log).toHaveBeenCalledWith("refused", { oid: OID, status: 503, reason: "window-memory" });
		await first.body.cancel();
	});

	it("asks again when the host answers a shorter range than the window a request joined", async () => {
		lfs.state.mode = "short";
		const media = await createStream();
		const path = await ticketPath(media);
		const [first, second] = await Promise.all([
			get(media, path, { Range: "bytes=0-" }),
			get(media, path, { Range: "bytes=80-" }),
		]);
		expect(first.headers.get("Content-Range")).toBe(`bytes 0-49/${SIZE}`);
		expect(second.status).toBe(206);
		expect(second.headers.get("Content-Range")).toBe(`bytes 80-129/${SIZE}`);
		expect(await bytesOf(second)).toEqual(VIDEO.slice(80, 130));
		expect(await bytesOf(first)).toEqual(VIDEO.slice(0, 50));
	});

	it("answers 502 and says so when the host names another size for the object", async () => {
		const log = jest.fn();
		const media = await createMediaStream({
			host: {},
			config: CONFIG,
			log,
			fetch: async (input, init) => {
				const request = new Request(input, init);
				if (request.url !== HREF || request.headers.get("range") === "bytes=0-0") return lfs.fetch(input, init);
				return new Response(VIDEO.slice(0, 100), {
					status: 206,
					headers: { "Content-Range": `bytes 0-99/${SIZE + 1}` },
				});
			},
		});

		expect((await get(media, await ticketPath(media), { Range: "bytes=0-99" })).status).toBe(502);
		expect(log).toHaveBeenCalledWith(
			"upstream-failed",
			expect.objectContaining({ oid: OID, reason: "size-mismatch" }),
		);
	});

	it("follows a redirect to another origin without the Authorization header", async () => {
		lfs.state.mode = "redirect";
		const media = await createStream();
		const response = await get(media, await ticketPath(media), { Range: "bytes=100-199" });

		expect(response.status).toBe(206);
		expect(await bytesOf(response)).toEqual(VIDEO.slice(100, 200));
		const href = lfs.state.reads.find((read) => read.url === HREF && read.range === "bytes=100-199");
		const storage = lfs.state.reads.find((read) => read.url === STORAGE && read.range === "bytes=100-199");
		expect(href.authorization).toBe("Basic lfs-action");
		expect(storage.authorization).toBeNull();
	});

	it("cancels the request to the host when the client goes away", async () => {
		lfs.state.mode = "stalled";
		const media = await createStream();
		const response = await get(media, await ticketPath(media), { Range: "bytes=0-" });
		const reader = response.body.getReader();
		await reader.read();
		await reader.cancel();
		await until(() => lfs.state.aborted === 1, "the request to the host is cancelled");
	});

	it("cancels the request to the host when the client goes away before the window opens", async () => {
		const media = await createStream({ config: { windowCacheBytes: WINDOW } });
		const path = await ticketPath(media);
		lfs.state.mode = "silent";
		const client = new AbortController();
		const pending = media.handle(
			new Request(`https://media.example/-/media/${path}`, {
				headers: { Range: "bytes=0-" },
				signal: client.signal,
			}),
			path,
			"1.2.3.4",
		);
		await until(() => lfs.hrefReads().length === 1, "the host is asked for the window");
		client.abort();

		expect((await pending).status).toBe(499);
		expect(lfs.state.aborted).toBe(1);
		lfs.state.mode = "range";
		const next = await get(media, path, { Range: "bytes=500-" });
		expect(next.status).toBe(206);
		expect(await bytesOf(next)).toEqual(VIDEO.slice(500, 500 + WINDOW));
	});

	it("takes a fresh LFS action when the cached href went stale", async () => {
		const media = await createStream();
		const path = await ticketPath(media);
		lfs.state.mode = "stale-once";
		const response = await get(media, path, { Range: "bytes=300-" });
		expect(response.status).toBe(206);
		expect(await bytesOf(response)).toEqual(VIDEO.slice(300, 400));
		expect(lfs.state.batches).toBe(2);
	});

	it.each([
		[undefined, "upstream"],
		[false, "unavailable"],
	])("reports a failed batch to a host whose wholeReadFallback is %p as %p", async (wholeReadFallback, code) => {
		let now = Date.parse("2026-10-16T12:00:00Z");
		const media = await createStream({ host: { wholeReadFallback }, now: () => now });
		const path = await ticketPath(media);
		lfs.state.batchStatus = 500;
		now += 11 * 60 * 1000;

		const response = await get(media, `${path}/status`);
		expect(await response.json()).toEqual({ state: "error", code });
	});

	it("reports the object ready without touching the disk cache", async () => {
		const media = await createStream();
		const response = await get(media, `${await ticketPath(media)}/status`);
		expect(await response.json()).toEqual({ state: "ready" });
	});

	it.each([
		["the socket peer when no proxy is trusted", 0, "6.6.6.6, 10.0.0.1", "6.6.6.6, 10.0.0.2", 429],
		["the hop a trusted proxy appended", 1, "6.6.6.6, 10.0.0.1", "6.6.6.6, 10.0.0.2", 206],
	])("counts a client's open streams by %s", async (_, trustedProxyHops, first, second, status) => {
		lfs.state.mode = "stalled";
		const media = await createStream({ config: { streamsPerClient: 1, trustedProxyHops } });
		const path = await ticketPath(media);
		const open = await get(media, path, { Range: "bytes=0-", "X-Forwarded-For": first }, "172.18.0.2");
		lfs.state.mode = "range";
		const next = await get(media, path, { Range: "bytes=500-", "X-Forwarded-For": second }, "172.18.0.2");
		expect(next.status).toBe(status);
		await open.body.cancel();
		await next.body?.cancel();
	});

	it("counts the open streams of a known viewer by the viewer, wherever they come from", async () => {
		lfs.state.mode = "stalled";
		const media = await createStream({ config: { streamsPerClient: 1, streamsPerTicket: 4 } });
		const ticketFor = async (viewer?: string) => {
			const issued = await media.issue({ remote: REMOTE, viewer }, { oid: OID, size: SIZE, mime: "video/mp4" });
			if (issued.kind !== "issued") throw new Error(`ticket refused: ${issued.status}`);
			return `v/${issued.ticket}`;
		};
		const [alice, bob, alicesOther] = [await ticketFor("alice"), await ticketFor("bob"), await ticketFor("alice")];

		const open = await get(media, alice, { Range: "bytes=0-" }, "10.0.0.1");
		lfs.state.mode = "range";
		const fromOffice = await get(media, bob, { Range: "bytes=500-" }, "10.0.0.1");
		expect(fromOffice.status).toBe(206);
		expect((await get(media, alicesOther, { Range: "bytes=500-" }, "10.9.9.9")).status).toBe(429);
		expect((await get(media, await ticketFor(), { Range: "bytes=500-" }, "10.0.0.1")).status).toBe(206);

		await open.body.cancel();
		await fromOffice.body.cancel();
	});

	it("answers 429 above the open streams of one ticket", async () => {
		lfs.state.mode = "stalled";
		const media = await createStream({ config: { streamsPerTicket: 1 } });
		const path = await ticketPath(media);
		const first = await get(media, path, { Range: "bytes=0-" });
		expect((await get(media, path, { Range: "bytes=0-" })).status).toBe(429);
		await first.body.cancel();
		lfs.state.mode = "range";
		expect((await get(media, path, { Range: "bytes=500-" })).status).toBe(206);
	});
});

describe("MediaStream with a host that ignores Range", () => {
	const waitUntilReady = async (media: MediaStream, path: string) => {
		for (let attempt = 0; attempt < 200; attempt++) {
			const status = await (await get(media, `${path}/status`)).json();
			if (status.state !== "preparing") return status;
			await new Promise((resolve) => setTimeout(resolve, 5));
		}
		throw new Error("the object was never prepared");
	};

	it("prepares the object on disk, answers 503 until then, and serves ranges from disk", async () => {
		lfs.state.mode = "no-range";
		let deliver: () => void;
		lfs.state.wholeObjectGate = new Promise((resolve) => (deliver = resolve));
		const media = await createStream();
		const path = await ticketPath(media);

		expect(await (await get(media, `${path}/status`)).json()).toMatchObject({ state: "preparing", size: SIZE });
		const early = await get(media, path, { Range: "bytes=0-" });
		expect(early.status).toBe(503);
		expect(early.headers.get("Retry-After")).toBe("2");

		deliver();
		expect(await waitUntilReady(media, path)).toEqual({ state: "ready" });
		const response = await get(media, path, { Range: "bytes=900-" });
		expect(response.status).toBe(206);
		expect(response.headers.get("Content-Range")).toBe(`bytes 900-999/${SIZE}`);
		expect(await bytesOf(response)).toEqual(VIDEO.slice(900));
		expect(lfs.state.reads.filter((read) => read.url === HREF && read.range === null)).toHaveLength(1);
	});

	it("answers an open range from disk a window at a time, as from the host", async () => {
		lfs.state.mode = "no-range";
		const media = await createStream();
		const path = await ticketPath(media);
		await waitUntilReady(media, path);

		const response = await get(media, path, { Range: "bytes=250-" });

		expect(response.headers.get("Content-Range")).toBe(`bytes 250-${250 + WINDOW - 1}/${SIZE}`);
		expect(await bytesOf(response)).toEqual(VIDEO.slice(250, 250 + WINDOW));
	});

	it("issues no ticket for a host that ignores Range when the server keeps no disk cache", async () => {
		lfs.state.mode = "no-range";
		const media = await createMediaStream({ host: {}, config: CONFIG, fetch: lfs.fetch });

		const issued = await media.issue({ remote: REMOTE }, { oid: OID, size: SIZE, mime: "video/mp4" });

		expect(issued).toEqual({ kind: "refused", status: 501 });
		expect(lfs.state.reads.every((read) => read.range === "bytes=0-0")).toBe(true);
	});

	it("reports Range unsupported for a ticket issued before the host was known to ignore it", async () => {
		lfs.state.mode = "stale-once";
		const media = await createMediaStream({ host: {}, config: CONFIG, fetch: lfs.fetch });
		const path = await ticketPath(media);
		lfs.state.mode = "no-range";

		const status = await get(media, `${path}/status`);
		expect(status.status).toBe(502);
		expect(await status.json()).toEqual({ state: "error", code: "range_unsupported" });
		expect((await get(media, path, { Range: "bytes=0-" })).status).toBe(502);
		expect(lfs.state.reads.filter((read) => read.url === HREF && read.range === null)).toHaveLength(0);
	});
});

describe("MediaStream on a host whose callers name the LFS host", () => {
	const ISOLATED: MediaStreamHost = { sharedState: false };
	const OBJECT = { oid: "", size: SIZE, mime: "video/mp4" as const };
	// A batch on the caller's own host may name any href, here a page of the origin the other remote's objects live on.
	const FORGED_BATCH = "https://evil.example/x/y.git/info/lfs/objects/batch";
	const FORGED_HREF = "https://git.example/users/sign_in";
	const FORGED: LfsRemote = { batchUrl: FORGED_BATCH, headers: { Authorization: "Bearer attacker" } };

	const withForgedBatch = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
		const url = new Request(input, init).url;
		if (url === FORGED_BATCH)
			return Response.json({
				objects: [{ oid: OID, size: SIZE, actions: { download: { href: FORGED_HREF } } }],
			});
		if (url === FORGED_HREF) return new Response("sign in", { status: 200 });
		return lfs.fetch(input, init);
	};
	const probes = () => lfs.state.reads.filter((read) => read.url === HREF && read.range === "bytes=0-0");

	it("sends the LFS host only the credentials of a batch's action, not the other headers it names", async () => {
		lfs.state.actionHeader = { authorization: "Basic lfs-action", "Metadata-Flavor": "Google" };
		const media = await createMediaStream({ host: ISOLATED, config: CONFIG, fetch: lfs.fetch });
		const issued = await media.issue({ remote: REMOTE }, { ...OBJECT, oid: OID });
		if (issued.kind !== "issued") throw new Error(`ticket refused: ${issued.status}`);

		await bytesOf(await get(media, `v/${issued.ticket}`, { Range: "bytes=0-" }));

		const reads = lfs.state.reads.filter((read) => read.url === HREF);
		expect(reads.length).toBeGreaterThan(0);
		for (const read of reads) expect(read).toMatchObject({ authorization: "Basic lfs-action", flavor: null });
	});

	it("sends every header of a batch's action where it chose the LFS host itself", async () => {
		lfs.state.actionHeader = { Authorization: "Basic lfs-action", "Metadata-Flavor": "Google" };
		const media = await createStream();

		await bytesOf(await get(media, await ticketPath(media), { Range: "bytes=0-" }));

		expect(lfs.hrefReads()[0]).toMatchObject({ authorization: "Basic lfs-action", flavor: "Google" });
	});

	it("keeps what a forged batch taught it about an origin to the remote that named it", async () => {
		const media = await createMediaStream({ host: ISOLATED, config: CONFIG, fetch: withForgedBatch });
		expect(await media.issue({ remote: FORGED }, { ...OBJECT, oid: OID })).toEqual({
			kind: "refused",
			status: 501,
		});

		const issued = await media.issue({ remote: REMOTE }, { ...OBJECT, oid: OID });
		if (issued.kind !== "issued") throw new Error(`ticket refused: ${issued.status}`);
		expect(issued.hostMode).toBe("range");
		const path = `v/${issued.ticket}`;
		expect(await (await get(media, `${path}/status`)).json()).toEqual({ state: "ready" });
		const response = await get(media, path, { Range: "bytes=0-9" });
		expect(response.status).toBe(206);
		expect(await bytesOf(response)).toEqual(VIDEO.slice(0, 10));
	});

	it("asks the host about Range once for a remote, not on every request of its tickets", async () => {
		const media = await createMediaStream({ host: ISOLATED, config: CONFIG, fetch: lfs.fetch });
		const path = await ticketPath(media);
		await get(media, `${path}/status`);
		await bytesOf(await get(media, path, { Range: "bytes=0-9" }));
		await bytesOf(await get(media, path, { Range: "bytes=500-509" }));
		await ticketPath(media);

		expect(probes()).toHaveLength(1);
	});

	it("never touches the disk store, even when it is given one", async () => {
		const disk = await createFsObjectStore({ dir: cacheDir, maxBytes: CONFIG.cacheMaxBytes });
		const touched: string[] = [];
		const store: MediaObjectCache = {
			get: (oid) => {
				touched.push(`get ${oid}`);
				return disk.get(oid);
			},
			create: (oid, size) => {
				touched.push(`create ${oid}`);
				return disk.create(oid, size);
			},
		};
		const media = await createMediaStream({ host: ISOLATED, config: CONFIG, store, fetch: lfs.fetch });
		const path = await ticketPath(media);
		lfs.state.mode = "no-range";

		expect((await get(media, path, { Range: "bytes=0-9" })).status).toBe(502);
		expect(await (await get(media, `${path}/status`)).json()).toEqual({
			state: "error",
			code: "range_unsupported",
		});
		expect(await media.issue({ remote: REMOTE }, { ...OBJECT, oid: OID })).toEqual({
			kind: "refused",
			status: 501,
		});
		expect(touched).toEqual([]);
		expect(lfs.state.reads.filter((read) => read.url === HREF && read.range === null)).toHaveLength(0);
	});
});

describe("MediaStream tickets", () => {
	it("answers a malformed ticket with 403, an expired one and one of another key with 410", async () => {
		let now = Date.parse("2026-10-07T12:00:00Z");
		const media = await createStream({ now: () => now });
		const restarted = await createStream({ now: () => now });
		const path = await ticketPath(media);
		expect((await get(media, "v/a.b")).status).toBe(403);
		expect((await get(restarted, path, { Range: "bytes=0-" })).status).toBe(410);
		now += 1801 * 1000;
		expect((await get(media, path, { Range: "bytes=0-" })).status).toBe(410);
	});

	it("keeps the remote it holds itself for as long as the ticket signed after a slow batch", async () => {
		let now = Date.parse("2026-10-07T12:00:00Z");
		const media = await createMediaStream({
			host: {},
			config: CONFIG,
			now: () => now,
			fetch: async (input, init) => {
				const response = await lfs.fetch(input, init);
				if (new Request(input, init).url === BATCH_URL) now += 50 * 1000;
				return response;
			},
		});
		const path = await ticketPath(media);
		now += (CONFIG.ticketTtlSeconds - 10) * 1000;
		expect((await get(media, path, { Range: "bytes=0-9" })).status).toBe(206);
	});

	it("keeps the remote of a ticket only once the ticket is issued", async () => {
		const put = jest.spyOn(RemoteVault.prototype, "put");
		const media = await createStream();
		lfs.state.batchStatus = 404;
		await media.issue({ remote: REMOTE }, { oid: OID, size: SIZE, mime: "video/mp4" });
		expect(put).not.toHaveBeenCalled();

		lfs.state.batchStatus = 200;
		await ticketPath(media);
		expect(put).toHaveBeenCalledTimes(1);
		put.mockRestore();
	});

	it("answers 410 when the remote a ticket names is gone", async () => {
		const secret = "a-secret-that-is-at-least-32-bytes-long";
		const issuer = await createStream({ config: { ticketSecret: secret } });
		const replica = await createStream({ config: { ticketSecret: secret } });
		expect((await get(replica, await ticketPath(issuer), { Range: "bytes=0-" })).status).toBe(410);
	});

	it("finds the remote of a host that names it itself", async () => {
		const media = await createStream({
			host: { resolveRemote: async (key) => (key === "gx/test/docs" ? REMOTE : null) },
		});
		const issued = await media.issue(
			{ remote: REMOTE, remoteKey: "gx/test/docs" },
			{ oid: OID, size: SIZE, mime: "video/mp4" },
		);
		if (issued.kind !== "issued") throw new Error("refused");
		const response = await get(media, `v/${issued.ticket}`, { Range: "bytes=0-9" });
		expect(await bytesOf(response)).toEqual(VIDEO.slice(0, 10));
	});

	it("logs a request that failed by its route, never by the ticket in its path", async () => {
		const log = jest.fn();
		const media = await createStream({
			log,
			host: {
				resolveRemote: async () => {
					throw new Error("host is down");
				},
			},
		});
		const issued = await media.issue(
			{ remote: REMOTE, remoteKey: "gx/docs" },
			{ oid: OID, size: SIZE, mime: "video/mp4" },
		);
		if (issued.kind !== "issued") throw new Error("refused");

		expect((await get(media, `v/${issued.ticket}/status`)).status).toBe(500);
		expect(log).toHaveBeenCalledWith("failed", { route: "status", error: "Error: host is down" });
		expect(JSON.stringify(log.mock.calls)).not.toContain(issued.ticket);
	});

	it.each([
		["answers Range", "range", "range"],
		["ignores Range", "no-range", "full"],
		["fails the probe", "stale-once", undefined],
	] as const)("tells how a host that %s answers Range, reading no more than the probe", async (_, mode, hostMode) => {
		lfs.state.mode = mode;
		const media = await createStream();

		const issued = await media.issue({ remote: REMOTE }, { oid: OID, size: SIZE, mime: "video/mp4" });

		if (issued.kind !== "issued") throw new Error(`ticket refused: ${issued.status}`);
		expect(issued.hostMode).toBe(hostMode);
		expect(lfs.state.reads.every((read) => read.range === "bytes=0-0")).toBe(true);
	});

	it.each([
		["the repository does not have the object", { batchError: { code: 404 } }, 404],
		["the host denies the credentials", { batchStatus: 403 }, 501],
		["the host does not know the repository", { batchStatus: 404 }, 501],
		["the host fails", { batchStatus: 500 }, 502],
	])("refuses to issue when %s", async (_, state, status) => {
		Object.assign(lfs.state, state);
		const media = await createStream();
		expect(await media.issue({ remote: REMOTE }, { oid: OID, size: SIZE, mime: "video/mp4" })).toEqual({
			kind: "refused",
			status,
		});
	});

	describe("POST ticket", () => {
		const post = (media: MediaStream, body: unknown) =>
			media.handle(
				new Request("https://media.example/-/media/ticket", { method: "POST", body: JSON.stringify(body) }),
				"ticket",
				"1.2.3.4",
			);
		const BODY = { repo: "gx/test/docs", oid: "", size: SIZE, mime: "video/mp4" };

		it("is not served by a host that issues tickets itself", async () => {
			expect((await post(await createStream(), { ...BODY, oid: OID })).status).toBe(404);
		});

		it("hands the host its own fields and answers with a link relative to the ticket endpoint", async () => {
			const authorize = jest.fn(async () => ({ kind: "granted" as const, remote: REMOTE }));
			const media = await createStream({ host: { authorize } });
			const response = await post(media, { ...BODY, oid: OID });

			expect(response.status).toBe(200);
			const { url, expiresAt } = await response.json();
			expect(url).toMatch(/^v\/[\w-]+\.[\w-]+$/);
			expect(expiresAt).toBeGreaterThan(Date.now());
			expect(authorize).toHaveBeenCalledWith(expect.any(Request), {
				oid: OID,
				size: SIZE,
				mime: "video/mp4",
				fields: { repo: "gx/test/docs" },
			});
			expect((await get(media, url, { Range: "bytes=0-9" })).status).toBe(206);
		});

		it("answers 501 and tells the mode of a host that cannot stream without a disk cache", async () => {
			lfs.state.mode = "no-range";
			const host: MediaStreamHost = { authorize: async () => ({ kind: "granted", remote: REMOTE }) };
			const withoutCache = await createMediaStream({ host, config: CONFIG, fetch: lfs.fetch });
			expect((await post(withoutCache, { ...BODY, oid: OID })).status).toBe(501);

			const withCache = await createStream({ host });
			expect(await (await post(withCache, { ...BODY, oid: OID })).json()).toMatchObject({ hostMode: "full" });
		});

		it("names in the ticket the viewer the host let in", async () => {
			const media = await createStream({
				host: { authorize: async () => ({ kind: "granted", remote: REMOTE, viewer: "alice" }) },
			});
			const { url } = await (await post(media, { ...BODY, oid: OID })).json();
			const [payload] = url.slice("v/".length).split(".");
			const fields = JSON.parse(atob(payload.replace(/-/g, "+").replace(/_/g, "/")));
			expect(fields[6]).toMatch(/^[\w-]{22}$/);
		});

		it("passes the host's refusal on", async () => {
			const media = await createStream({ host: { authorize: async () => ({ kind: "refused", status: 403 }) } });
			expect((await post(media, { ...BODY, oid: OID })).status).toBe(403);
		});

		it.each([
			["a foreign mime", { mime: "text/html" }],
			["a bad oid", { oid: "../../etc" }],
			["a negative size", { size: -1 }],
		])("refuses a body with %s", async (_, change) => {
			const media = await createStream({
				host: { authorize: async () => ({ kind: "granted", remote: REMOTE }) },
			});
			expect((await post(media, { ...BODY, oid: OID, ...change })).status).toBe(400);
		});
	});
});

describe("clientAddress", () => {
	it("takes the hop the outermost trusted proxy appended, not what the client claimed before it", () => {
		expect(clientAddress("6.6.6.6, 10.0.0.7", "172.18.0.2", 1)).toBe("10.0.0.7");
		expect(clientAddress("6.6.6.6, 1.1.1.1, 10.1.1.1", "172.18.0.2", 2)).toBe("1.1.1.1");
	});

	it("trusts no proxy by default, and falls back to the socket peer without a forwarded hop", () => {
		expect(clientAddress("6.6.6.6", "10.0.0.7", 0)).toBe("10.0.0.7");
		expect(clientAddress("6.6.6.6", "10.0.0.7", Number.NaN)).toBe("10.0.0.7");
		expect(clientAddress(null, "10.0.0.7", 1)).toBe("10.0.0.7");
		expect(clientAddress("", "10.0.0.7", 1)).toBe("10.0.0.7");
		expect(clientAddress(undefined, undefined, 1)).toBeNull();
	});
});
