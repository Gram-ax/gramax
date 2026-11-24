/** @jest-environment node */
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readdir, rename, rm, stat, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import until from "../test/until";
import { createConfiguredObjectStore, createFsObjectStore } from "./node/fsObjectStore";
import { type MediaObjectCache, ObjectPreparations, type OpenObject, type Preparation } from "./objects";

const bytes = (length: number, seed: number) => Uint8Array.from({ length }, (_, i) => (i * seed + 1) % 256);
const oidOf = (data: Uint8Array) => createHash("sha256").update(data).digest("hex");

const bodyOf = (data: Uint8Array, chunk = 64) => {
	let offset = 0;
	return new ReadableStream<Uint8Array>({
		pull(controller) {
			if (offset >= data.length) return controller.close();
			controller.enqueue(data.slice(offset, offset + chunk));
			offset += chunk;
		},
	});
};

const opener = (data: Uint8Array, length: number | null = data.length): OpenObject & jest.Mock =>
	jest.fn(async () => ({ body: bodyOf(data), length }));

const cached = async (store: MediaObjectCache, oid: string) => {
	const file = await store.get(oid);
	return new Uint8Array(await new Response(file.slice(0, file.size)).arrayBuffer());
};

let dir: string;

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "media-objects-"));
});

afterEach(async () => {
	await rm(dir, { recursive: true, force: true });
});

const settle = async (
	preparations: ObjectPreparations,
	oid: string,
	size: number,
	open: OpenObject,
): Promise<Preparation> => {
	for (let attempt = 0; attempt < 200; attempt++) {
		const preparation = await preparations.prepare(oid, size, open);
		if (preparation.state !== "preparing") return preparation;
		await new Promise((resolve) => setTimeout(resolve, 5));
	}
	throw new Error("preparation never settled");
};

const preparationsWith = async (
	maxBytes: number,
	options: Partial<ConstructorParameters<typeof ObjectPreparations>[1]> = {},
) => {
	const store = await createFsObjectStore({ dir, maxBytes, protectMs: 0, now: options.now });
	const onError = jest.fn();
	const preparations = new ObjectPreparations(store, {
		maxDownloads: 2,
		idleTimeoutMs: 1000,
		errorTtlMs: 60_000,
		now: Date.now,
		onError,
		detached: (work) => work(),
		...options,
	});
	return { store, preparations, onError };
};

describe("fs object store", () => {
	it("evicts the least recently used object to make room", async () => {
		const [a, b, c] = [bytes(400, 3), bytes(400, 5), bytes(400, 7)];
		let now = Date.now();
		const { store, preparations } = await preparationsWith(1000, { now: () => now });
		await settle(preparations, oidOf(a), a.length, opener(a));
		await settle(preparations, oidOf(b), b.length, opener(b));
		now += 1000;
		await store.get(oidOf(a));
		now += 1000;

		expect(await settle(preparations, oidOf(c), c.length, opener(c))).toEqual({ state: "ready" });
		expect(await store.get(oidOf(b))).toBeNull();
		expect(await store.get(oidOf(a))).not.toBeNull();
		expect(await cached(store, oidOf(c))).toEqual(c);
	});

	it("reserves the whole size before the first byte and refuses what cannot fit", async () => {
		const store = await createFsObjectStore({ dir, maxBytes: 1000, protectMs: 60_000 });
		const first = await store.create(oidOf(bytes(600, 3)), 600);
		expect("refused" in first).toBe(false);
		expect(await store.create(oidOf(bytes(600, 5)), 600)).toEqual({ refused: "no_space" });
		expect(await store.create(oidOf(bytes(2000, 5)), 2000)).toEqual({ refused: "too_large" });
		if (!("refused" in first)) await first.abort();
		const second = await store.create(oidOf(bytes(600, 5)), 600);
		if ("refused" in second) throw new Error("refused after the reservation was freed");
		await second.abort();
	});

	it("does not evict an object read a moment ago", async () => {
		const a = bytes(600, 3);
		const store = await createFsObjectStore({ dir, maxBytes: 1000, protectMs: 60_000 });
		const writer = await store.create(oidOf(a), a.length);
		if ("refused" in writer) throw new Error("refused");
		await writer.write(a);
		expect(await writer.commit()).toBe(true);
		expect(await store.create(oidOf(bytes(600, 5)), 600)).toEqual({ refused: "no_space" });
	});

	it("keeps nothing whose sha256 on disk differs from the oid", async () => {
		const store = await createFsObjectStore({ dir, maxBytes: 1000 });
		const oid = oidOf(bytes(100, 3));
		const writer = await store.create(oid, 100);
		if ("refused" in writer) throw new Error("refused");
		await writer.write(bytes(100, 5));
		expect(await writer.commit()).toBe(false);
		expect(await store.get(oid)).toBeNull();
		expect(await readdir(join(dir, oid.slice(0, 2)))).toEqual([]);
	});

	it("keeps a response reading while another request for the same object arrives", async () => {
		const a = bytes(300_000, 3);
		let now = Date.now();
		const store = await createFsObjectStore({ dir, maxBytes: 1_000_000, now: () => now });
		const writer = await store.create(oidOf(a), a.length);
		if ("refused" in writer) throw new Error("refused");
		await writer.write(a);
		await writer.commit();

		const first = (await store.get(oidOf(a))).slice(0, a.length).getReader();
		const received = [(await first.read()).value];
		now += 1234;
		await store.get(oidOf(a));
		for (;;) {
			const { done, value } = await first.read();
			if (done) break;
			received.push(value);
		}

		expect(Buffer.concat(received).equals(a)).toBe(true);
	});

	it("forgets an object whose file is gone, and fails on a file it cannot reach", async () => {
		const a = bytes(100, 3);
		const store = await createFsObjectStore({ dir, maxBytes: 1000 });
		const writer = await store.create(oidOf(a), a.length);
		if ("refused" in writer) throw new Error("refused");
		await writer.write(a);
		await writer.commit();
		const shard = join(dir, oidOf(a).slice(0, 2));

		await rename(shard, `${shard}.aside`);
		await writeFile(shard, "");
		await expect(store.get(oidOf(a))).rejects.toMatchObject({ code: "ENOTDIR" });
		await rm(shard);
		await rename(`${shard}.aside`, shard);
		expect(await cached(store, oidOf(a))).toEqual(a);

		await rm(join(shard, oidOf(a)));
		expect(await store.get(oidOf(a))).toBeNull();
	});

	it("finds the objects of an earlier run and drops its stale partial files", async () => {
		const a = bytes(100, 3);
		const shard = join(dir, oidOf(a).slice(0, 2));
		await mkdir(shard, { recursive: true });
		await writeFile(join(shard, oidOf(a)), a);
		const part = join(shard, `${oidOf(a)}.abc.part`);
		await writeFile(part, a.slice(0, 10));
		const old = (Date.now() - 2 * 60 * 60 * 1000) / 1000;
		await utimes(part, old, old);

		const store = await createFsObjectStore({ dir, maxBytes: 1000 });
		expect(await cached(store, oidOf(a))).toEqual(a);
		await expect(stat(part)).rejects.toThrow();
	});
});

describe("ObjectPreparations", () => {
	it("downloads an object once however many readers ask for it", async () => {
		const a = bytes(500, 3);
		const open = opener(a);
		const { preparations } = await preparationsWith(10_000);
		const asked = await Promise.all([1, 2, 3].map(() => preparations.prepare(oidOf(a), a.length, open)));

		expect(asked.every((preparation) => preparation.state === "preparing")).toBe(true);
		expect(await settle(preparations, oidOf(a), a.length, open)).toEqual({ state: "ready" });
		expect(open).toHaveBeenCalledTimes(1);
	});

	it("asks the store again after a read of it failed", async () => {
		const a = bytes(100, 3);
		const { store, preparations } = await preparationsWith(10_000);
		const get = jest.spyOn(store, "get").mockRejectedValueOnce(new Error("EMFILE"));

		await expect(preparations.prepare(oidOf(a), a.length, opener(a))).rejects.toThrow("EMFILE");
		expect(await settle(preparations, oidOf(a), a.length, opener(a))).toEqual({ state: "ready" });
		get.mockRestore();
	});

	it("stops a host that sends more than the object size", async () => {
		const a = bytes(300, 3);
		const tooLong = new Uint8Array([...a, ...bytes(50, 9)]);
		const { preparations, onError } = await preparationsWith(10_000);

		expect(await settle(preparations, oidOf(a), a.length, opener(tooLong, null))).toEqual({
			state: "error",
			code: "corrupt",
		});
		expect(onError).toHaveBeenCalledWith(oidOf(a), "corrupt", expect.any(Error));
		expect(await readdir(join(dir, oidOf(a).slice(0, 2)))).toEqual([]);
	});

	it("refuses a host that announces another size", async () => {
		const a = bytes(300, 3);
		const { preparations } = await preparationsWith(10_000);
		expect(await settle(preparations, oidOf(a), a.length, opener(a, 999))).toEqual({
			state: "error",
			code: "corrupt",
		});
	});

	it("reports a body whose sha256 differs from the oid as corrupt", async () => {
		const a = bytes(300, 3);
		const { preparations } = await preparationsWith(10_000);
		expect(await settle(preparations, oidOf(a), a.length, opener(bytes(300, 5)))).toEqual({
			state: "error",
			code: "corrupt",
		});
	});

	it("reports an object above the cache limit as too large, without fetching a byte of it", async () => {
		const a = bytes(300, 3);
		const { preparations } = await preparationsWith(100);
		const open = opener(a);
		expect(await settle(preparations, oidOf(a), a.length, open)).toEqual({
			state: "error",
			code: "too_large",
		});
		expect(open).not.toHaveBeenCalled();
	});

	it("fetches nothing for an object the room another one has taken leaves no space for", async () => {
		const [a, b] = [bytes(60, 3), bytes(60, 5)];
		const { preparations } = await preparationsWith(100);
		let stop: () => void;
		const held = new Promise<void>((resolve) => (stop = resolve));
		const stalled = jest.fn(async () => ({
			body: new ReadableStream<Uint8Array>({
				pull: async (controller) => {
					await held;
					controller.error(new Error("the host went away"));
				},
			}),
			length: 60,
		}));
		await preparations.prepare(oidOf(a), a.length, stalled);
		await until(() => stalled.mock.calls.length === 1, "the first object is being fetched");

		const open = opener(b);
		expect(await settle(preparations, oidOf(b), b.length, open)).toEqual({ state: "error", code: "no_space" });
		expect(open).not.toHaveBeenCalled();
		// Its part file is closed once its fetch ends.
		stop();
		await settle(preparations, oidOf(a), a.length, stalled);
	});

	it("runs at most maxDownloads at once and keeps the rest waiting with nothing received", async () => {
		const objects = [bytes(100, 3), bytes(100, 5), bytes(100, 7)];
		// By object: a download takes its room in the store before it opens, so they open in no fixed order.
		const gates = new Map<number, () => void>();
		const gated = (data: Uint8Array, index: number): OpenObject =>
			jest.fn(async () => {
				await new Promise<void>((resolve) => gates.set(index, resolve));
				return { body: bodyOf(data), length: data.length };
			});
		const opens = objects.map(gated);
		const { preparations } = await preparationsWith(10_000);

		const opened = () => opens.map((open) => (open as jest.Mock).mock.calls.length);

		await Promise.all(objects.map((data, i) => preparations.prepare(oidOf(data), data.length, opens[i])));
		await until(() => opened()[1] === 1, "the second download starts");
		expect(opened()).toEqual([1, 1, 0]);

		gates.get(0)();
		await settle(preparations, oidOf(objects[0]), 100, opens[0]);
		await until(() => opened()[2] === 1, "the third download starts once the first is over");
		for (const gate of gates.values()) gate();
		expect(await settle(preparations, oidOf(objects[2]), 100, opens[2])).toEqual({ state: "ready" });
	});

	it("gives up on a host that stops sending", async () => {
		const a = bytes(300, 3);
		const stalled: OpenObject = async (signal) => ({
			length: a.length,
			body: new ReadableStream<Uint8Array>({
				start(controller) {
					controller.enqueue(a.slice(0, 10));
					signal.addEventListener("abort", () => controller.error(signal.reason));
				},
			}),
		});
		const { preparations } = await preparationsWith(10_000, { idleTimeoutMs: 20 });
		expect(await settle(preparations, oidOf(a), a.length, stalled)).toEqual({ state: "error", code: "upstream" });
	});
});

describe("createConfiguredObjectStore", () => {
	it("keeps no cache without a configured directory, not even in the temp directory", async () => {
		const onError = jest.fn();
		expect(await createConfiguredObjectStore({ cacheMaxBytes: 1000 }, onError)).toBeUndefined();
		expect(onError).not.toHaveBeenCalled();
	});

	it("caches in the configured directory", async () => {
		const store = await createConfiguredObjectStore(
			{ cacheDir: join(dir, "cache"), cacheMaxBytes: 1000 },
			jest.fn(),
		);
		expect(store).toBeDefined();
		expect((await stat(join(dir, "cache"))).isDirectory()).toBe(true);
	});

	it("reports a directory it cannot use and keeps no cache", async () => {
		const file = join(dir, "file");
		await writeFile(file, "");
		const onError = jest.fn();
		expect(
			await createConfiguredObjectStore({ cacheDir: join(file, "cache"), cacheMaxBytes: 1000 }, onError),
		).toBeUndefined();
		expect(onError).toHaveBeenCalled();
	});
});
