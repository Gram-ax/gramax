/**
 * @jest-environment node
 */
import type { CatalogsDbRequest } from "@core/CatalogsDb/CatalogsDb";
import { setWebCatalogsDb, webCatalogsDb, withWebCatalogChanges } from "./WebCatalogChanges";

/** Web Locks as a browser grants them: shared holders together, an exclusive one alone, in the order asked. */
const webLocks = () => {
	const held = new Map<string, { mode: LockMode; count: number }>();
	const waiting: (() => void)[] = [];
	const free = (name: string, mode: LockMode) => {
		const lock = held.get(name);
		return !lock || (mode === "shared" && lock.mode === "shared");
	};
	const request = async (name: string, ...rest: unknown[]) => {
		const run = rest.at(-1) as () => Promise<unknown>;
		const mode = ((rest.length > 1 ? (rest[0] as { mode?: LockMode }).mode : undefined) ?? "exclusive") as LockMode;
		while (!free(name, mode)) await new Promise<void>((resolve) => waiting.push(resolve));
		const lock = held.get(name) ?? { mode, count: 0 };
		lock.count++;
		held.set(name, lock);
		try {
			return await run();
		} finally {
			if (--lock.count === 0) held.delete(name);
			for (const wake of waiting.splice(0)) wake();
		}
	};
	const query = async () => ({ held: [...held.keys()].map((name) => ({ name })) });
	return { request, query };
};

let requests: CatalogsDbRequest[];

beforeEach(() => {
	requests = [];
	Object.assign(globalThis, {
		navigator: { locks: webLocks() },
		localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
	});
	setWebCatalogsDb(async (request) => {
		requests.push(request);
		return true;
	});
});

describe("A clone in a web workspace", () => {
	test("lets a write in another catalog through while it downloads", async () => {
		let finish: () => void = () => {};
		const download = new Promise<void>((resolve) => {
			finish = resolve;
		});
		const clone = withWebCatalogChanges("git", "clone", { opts: { to: "/mnt/docs/big" } }, () => download);
		await new Promise((resolve) => setTimeout(resolve, 0));

		const write = withWebCatalogChanges(
			"fs",
			"write_file",
			{ scope: { kind: "disk", root: "/mnt/docs" }, path: "small/a.md" },
			async () => "written",
		);

		await expect(write).resolves.toBe("written");
		finish();
		await clone;
		expect(requests.map(({ kind }) => kind)).toEqual(["git-start", "dirty", "git-end"]);
	});

	test("does not mark the files changed for a fetch, which writes only into .git", async () => {
		await withWebCatalogChanges("git", "fetch", { repoPath: "/mnt/docs/a" }, async () => {});

		expect(requests).toEqual([]);
	});

	test("does not mark the files changed for a commit or a new branch, which leave the working tree as it is", async () => {
		await withWebCatalogChanges("git", "commit", { repoPath: "/mnt/docs/a" }, async () => {});
		await withWebCatalogChanges("git", "new_branch", { repoPath: "/mnt/docs/a" }, async () => {});

		expect(requests).toEqual([]);
	});
});

describe("An attachment written in a web workspace", () => {
	const held = () => {
		let finish: () => void = () => {};
		const written = new Promise<void>((resolve) => {
			finish = resolve;
		});
		return { written, finish };
	};
	const disk = { kind: "disk", root: "/mnt/docs" };

	test("lets a pass of the index through while it is written, and is marked changed again after it", async () => {
		const { written, finish } = held();
		const write = withWebCatalogChanges("fs", "write_file", { scope: disk, path: "a/video.mp4" }, () => written);
		await new Promise((resolve) => setTimeout(resolve, 0));

		await webCatalogsDb({ kind: "search-saved", key: "k", revision: 1, catalogs: ["a"], complete: true });
		finish();
		await write;

		expect(requests.map(({ kind }) => kind)).toEqual(["dirty", "search-saved", "dirty"]);
	});

	test("an article is written under the lock on the files, as before", async () => {
		const { written, finish } = held();
		const write = withWebCatalogChanges("fs", "write_file", { scope: disk, path: "a/article.md" }, () => written);
		await new Promise((resolve) => setTimeout(resolve, 0));

		const pass = webCatalogsDb({ kind: "search-saved", key: "k", revision: 1, catalogs: ["a"], complete: true });
		await new Promise((resolve) => setTimeout(resolve, 0));
		finish();
		await Promise.all([write, pass]);

		expect(requests.map(({ kind }) => kind)).toEqual(["dirty", "search-saved"]);
	});
});
