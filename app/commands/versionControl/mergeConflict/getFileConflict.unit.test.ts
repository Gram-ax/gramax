import DFPIOError from "@core/FileProvider/DiskFileProvider/DFPIOError";
import type Path from "@core/FileProvider/Path/Path";
import PathClass from "@core/FileProvider/Path/Path";
import getFileConflict from "./getFileConflict";

const BINARY_PATH = "assets/archive.bin";
const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x00, 0x01, 0x02, 0x03]);
const webpBytes = Buffer.from([0x52, 0x49, 0x46, 0x46, 0x00, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50]);
const svgBytes = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle r="4"/></svg>');

const LFS_OID = "a".repeat(64);
const lfsPointerText = (oid: string, size: number) =>
	Buffer.from(`version https://git-lfs.github.com/spec/v1\noid sha256:${oid}\nsize ${size}\n`);

const incomingCommit = {
	authorEmail: "inc@example.com",
	authorName: "Incoming Author",
	oid: "commit-oid",
	timestamp: 1_789_718_400,
};

const setup = ({
	path = BINARY_PATH,
	snapshots,
	diskFiles = {},
	stateValue = "stashConflict",
	stashHash = "stash-oid",
	stashReapplyFailed = false,
	headOid = "head-oid",
}: {
	path?: string;
	snapshots: Record<string, Buffer | undefined | Error>;
	diskFiles?: Record<string, Buffer>;
	stateValue?: string;
	stashHash?: string;
	stashReapplyFailed?: boolean;
	headOid?: string;
}) => {
	const files = new Map<string, Buffer>(Object.entries(diskFiles));
	const stateProvider = {
		inner:
			stateValue === "mergeConflict" || stateValue === "stashConflict"
				? {
						data: {
							conflictFiles: [
								{
									incoming: { oid: "inc-oid", path },
									incomingCommit,
									mineFallback: { oid: "mine-oid", path },
									path,
								},
							],
							...(stateValue === "stashConflict" ? { stashHash, stashReapplyFailed } : {}),
						},
						value: stateValue,
					}
				: { value: stateValue },
	};

	const fp = {
		readAsBinary: jest.fn(async (file: Path) => {
			const data = files.get(file.value);
			if (!data) throw Object.assign(new Error("not found"), { code: "NotFound" });
			return data;
		}),
	};

	const catalog = {
		repo: {
			conflictManifest: {
				readSnapshotAsBinary: jest.fn(async (side: { oid: string }) => {
					const value = snapshots[side.oid];
					if (value instanceof Error) throw value;
					return value;
				}),
			},
			getState: async () => stateProvider,
			gvc: { getHeadCommit: jest.fn(async () => ({ toString: () => headOid })) },
			path: new PathClass("repo"),
		},
	};

	Reflect.set(getFileConflict, "_app", {
		wm: {
			current: () => ({
				getCatalog: async () => catalog,
				getFileProvider: () => fp,
			}),
		},
	});

	return () => getFileConflict.do({ catalogName: "docs", ctx: {} as never, path });
};

describe("getFileConflict", () => {
	test("marks files with a NUL byte in the first 8000 bytes as binary", async () => {
		const mine = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x00, 0x01]);
		const incoming = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x00, 0x02, 0x03]);
		const run = setup({ snapshots: { "inc-oid": incoming, "mine-oid": mine }, stateValue: "mergeConflict" });

		const result = await run();

		expect(result).toEqual({
			incoming: { oid: "inc-oid", size: incoming.length },
			incomingCommit,
			isBinary: true,
			mine: { oid: "mine-oid", size: mine.length },
			path: BINARY_PATH,
		});
	});

	test("treats files with a NUL byte only after 8000 bytes as text", async () => {
		const mine = Buffer.concat([Buffer.alloc(8000, 0x61), Buffer.from([0x00])]);
		const incoming = Buffer.from("plain text");
		const run = setup({ snapshots: { "inc-oid": incoming, "mine-oid": mine }, stateValue: "mergeConflict" });

		const result = await run();

		expect(result?.isBinary).toBe(false);
		expect(result?.mine?.content).toBe(mine.toString("utf8"));
		expect(result?.incoming?.content).toBe("plain text");
	});

	test("treats undefined snapshot bytes as an absent side", async () => {
		const incoming = Buffer.from("incoming content");
		const run = setup({ snapshots: { "inc-oid": incoming, "mine-oid": undefined }, stateValue: "mergeConflict" });

		const result = await run();

		expect(result).toEqual({
			incoming: { content: "incoming content", oid: "inc-oid", size: incoming.length },
			incomingCommit,
			isBinary: false,
			mine: null,
			path: BINARY_PATH,
		});
	});

	test("returns null when both frozen snapshots are undefined", async () => {
		const run = setup({ snapshots: { "inc-oid": undefined, "mine-oid": undefined }, stateValue: "mergeConflict" });

		await expect(run()).resolves.toBeNull();
	});

	test("ignores ENOENT errors from snapshot reads", async () => {
		const enoent = new DFPIOError({ code: "ENOENT", message: "not found", name: "ENOENT" });
		const mine = Buffer.from([0x00, 0x01]);
		const run = setup({ snapshots: { "inc-oid": enoent, "mine-oid": mine }, stateValue: "mergeConflict" });

		const result = await run();

		expect(result).toEqual({
			incoming: null,
			incomingCommit,
			isBinary: true,
			mine: { oid: "mine-oid", size: 2 },
			path: BINARY_PATH,
		});
	});

	test("returns null outside conflict states", async () => {
		const run = setup({ snapshots: {}, stateValue: "default" });

		await expect(run()).resolves.toBeNull();
	});

	test("returns scoped paths without inline base64 or content for stashConflict image", async () => {
		const call = setup({
			path: "dir/pic.webp",
			snapshots: { "inc-oid": webpBytes, "mine-oid": pngBytes },
		});

		const result = await call();

		expect(result?.isBinary).toBe(true);
		expect(result?.mine).toEqual({
			oid: "mine-oid",
			path: "dir/pic.webp",
			scope: { commit: "stash-oid" },
			size: pngBytes.length,
		});
		expect(result?.incoming).toEqual({
			oid: "inc-oid",
			path: "dir/pic.webp",
			scope: { commit: "commit-oid" },
			size: webpBytes.length,
		});
		expect(result?.mine?.imageUrl).toBeUndefined();
		expect(result?.incoming?.imageUrl).toBeUndefined();
	});

	test("uses concrete HEAD commit scope for mine side in mergeConflict", async () => {
		const call = setup({
			headOid: "head-commit-sha",
			path: "dir/pic.webp",
			snapshots: { "inc-oid": webpBytes, "mine-oid": pngBytes },
			stateValue: "mergeConflict",
		});

		const result = await call();

		expect(result?.mine?.scope).toEqual({ commit: "head-commit-sha" });
		expect(result?.incoming?.scope).toEqual({ commit: "commit-oid" });
	});

	test("falls back to inline snapshot imageUrl on stashReapplyFailed instead of stale commit scopes", async () => {
		const call = setup({
			path: "dir/pic.webp",
			snapshots: { "inc-oid": webpBytes, "mine-oid": pngBytes },
			stashReapplyFailed: true,
		});

		const result = await call();

		expect(result?.mine?.scope).toBeUndefined();
		expect(result?.incoming?.scope).toBeUndefined();
		expect(result?.mine?.imageUrl).toBe(`data:image/webp;base64,${pngBytes.toString("base64")}`);
		expect(result?.incoming?.imageUrl).toBe(`data:image/webp;base64,${webpBytes.toString("base64")}`);
	});

	test("returns scoped path without raw XML content for svg conflict", async () => {
		const call = setup({
			path: "dir/diagram.svg",
			snapshots: { "inc-oid": svgBytes, "mine-oid": svgBytes },
		});

		const result = await call();

		expect(result?.isBinary).toBe(false);
		expect(result?.mine).toEqual({
			oid: "mine-oid",
			path: "dir/diagram.svg",
			scope: { commit: "stash-oid" },
			size: svgBytes.length,
		});
		expect(result?.mine?.content).toBeUndefined();
		expect(result?.incoming?.content).toBeUndefined();
	});

	test("marks LFS image sides as binary with scoped paths and resolved or pointer sizes", async () => {
		const lfsPath = `repo/.git/lfs/objects/${LFS_OID.slice(0, 2)}/${LFS_OID.slice(2, 4)}/${LFS_OID}`;
		const call = setup({
			diskFiles: { [lfsPath]: webpBytes },
			path: "dir/lfs.webp",
			snapshots: {
				"inc-oid": lfsPointerText("b".repeat(64), 12345),
				"mine-oid": lfsPointerText(LFS_OID, webpBytes.length),
			},
		});

		const result = await call();

		expect(result?.isBinary).toBe(true);
		expect(result?.mine).toEqual({
			oid: "mine-oid",
			path: "dir/lfs.webp",
			scope: { commit: "stash-oid" },
			size: webpBytes.length,
		});
		expect(result?.incoming).toEqual({
			oid: "inc-oid",
			path: "dir/lfs.webp",
			scope: { commit: "commit-oid" },
			size: 12345,
		});
	});
});
