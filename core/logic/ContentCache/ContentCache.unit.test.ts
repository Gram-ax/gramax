import type { CacheFile } from "./CacheFile";
import { ContentCache, DependencyCheck } from "./ContentCache";
import type { Dependency } from "./Dependency";

const article = (path: string, fingerprint: string | null): Dependency => ({ kind: "article", key: path, fingerprint });
const file = (path: string, fingerprint: string | null): Dependency => ({ kind: "file", key: path, fingerprint });
/** A prop as the article at `reader` resolved it, walking up its parents. */
const prop = (reader: string, name: string, fingerprint: string): Dependency => ({
	kind: "prop",
	key: `${reader}\n${name}`,
	fingerprint,
});

/** The workspace as a map of what each dependency reads now; a dependency missing from it can't be told. */
const workspace = (now: Dependency[]) => {
	const taken = jest.fn(async (dependency: Dependency) => {
		return now.find(({ kind, key }) => kind === dependency.kind && key === dependency.key);
	});
	return { check: () => new DependencyCheck(taken), taken };
};

const complete = (list: Dependency[]) => ({ list, complete: true });

describe("ContentCache", () => {
	const main = [
		article("docs/main.md", "m1"),
		article("docs/.gramax/fragments/f.md", "f1"),
		file("docs/t.yaml", "t1"),
	];

	test("gives back an entry whose sources read the same", async () => {
		const cache = new ContentCache<string>();
		cache.put("main", "parsed main", complete(main));

		expect(await cache.take("main", workspace(main).check())).toBe("parsed main");
	});

	test("drops an entry one of whose sources changed, a fragment's included", async () => {
		const cache = new ContentCache<string>();
		cache.put("main", "parsed main", complete(main));
		const edited = [main[0], article("docs/.gramax/fragments/f.md", "f2"), main[2]];

		expect(await cache.take("main", workspace(edited).check())).toBeUndefined();
		expect(cache.entries().has("main")).toBe(false);
	});

	test("drops an entry that found nothing where a file has appeared", async () => {
		const cache = new ContentCache<string>();
		cache.put("main", "parsed main", complete([article("docs/main.md", "m1"), article("docs/nowhere.md", null)]));

		const appeared = workspace([article("docs/main.md", "m1"), article("docs/nowhere.md", "n1")]);

		expect(await cache.take("main", appeared.check())).toBeUndefined();
	});

	test("keeps giving back an entry whose missing source is still missing", async () => {
		const cache = new ContentCache<string>();
		const list = [article("docs/main.md", "m1"), article("docs/nowhere.md", null)];
		cache.put("main", "parsed main", complete(list));

		expect(await cache.take("main", workspace(list).check())).toBe("parsed main");
	});

	test("drops an entry a source of which can't be told now", async () => {
		const cache = new ContentCache<string>();
		cache.put("main", "parsed main", complete(main));

		expect(await cache.take("main", workspace(main.slice(0, 2)).check())).toBeUndefined();
		expect(cache.entries().has("main")).toBe(false);
	});

	test("drops an entry whose fingerprint failed to be taken", async () => {
		const cache = new ContentCache<string>();
		cache.put("main", "parsed main", complete(main));
		const failing = new DependencyCheck(async () => {
			throw new Error("I/O error");
		});

		expect(await cache.take("main", failing)).toBeUndefined();
	});

	test("keeps no incomplete result, and forgets the one it had", async () => {
		const cache = new ContentCache<string>();
		cache.put("main", "parsed main", complete(main));
		cache.put("main", "half of main", { list: main, complete: false });

		expect(cache.entries().has("main")).toBe(false);
		expect(cache.dependentsOf(["docs/main.md"])).toEqual([]);
	});

	test("takes each fingerprint once a pass, however many entries share it", async () => {
		const cache = new ContentCache<string>();
		const schema = file("docs/t.yaml", "t1");
		cache.put("a", "parsed a", complete([article("docs/a.md", "a1"), schema]));
		cache.put("b", "parsed b", complete([article("docs/b.md", "b1"), schema]));
		const { check, taken } = workspace([article("docs/a.md", "a1"), article("docs/b.md", "b1"), schema]);

		const pass = check();
		await cache.take("a", pass);
		await cache.take("b", pass);

		expect(taken.mock.calls.filter(([dependency]) => dependency.key === "docs/t.yaml")).toHaveLength(1);
	});

	test("finds the entries that read an article or a file at a path, through fragments too", () => {
		const cache = new ContentCache<string>();
		cache.put("main", "parsed main", complete(main));
		cache.put("other", "parsed other", complete([article("docs/other.md", "o1"), file("docs/t.yaml", "t1")]));

		expect(cache.dependentsOf(["docs/.gramax/fragments/f.md"])).toEqual(["main"]);
		expect(cache.dependentsOf(["docs/t.yaml"])).toEqual(["main", "other"]);
		expect(cache.dependentsOf(["docs/unrelated.md"])).toEqual([]);
	});

	test("finds the entries whose props were walked through the folder of a changed category file", () => {
		const cache = new ContentCache<string>();
		cache.put(
			"main",
			"parsed main",
			complete([article("docs/section/main.md", "m1"), prop("docs/section/main.md", "variables", "v1")]),
		);
		cache.put(
			"other",
			"parsed other",
			complete([article("docs/other/page.md", "p1"), prop("docs/other/page.md", "variables", "v2")]),
		);

		expect(cache.dependentsOf(["docs/section/_index.md"])).toEqual(["main"]);
		expect(cache.dependentsOf(["docs/.doc-root.yaml"]).sort()).toEqual(["main", "other"]);
		expect(cache.dependentsOf(["docs/sections/_index.md"])).toEqual([]);
	});

	test("keeps an entry put while an older one was being checked", async () => {
		const cache = new ContentCache<string>();
		cache.put("main", "parsed main", complete(main));
		let answer: (fingerprint: string) => void;
		const fingerprints = new Promise<string>((resolve) => {
			answer = resolve;
		});
		const slow = new DependencyCheck(async (dependency) => ({ ...dependency, fingerprint: await fingerprints }));

		const taking = cache.take("main", slow);
		cache.put("main", "parsed main again", complete(main));
		answer("changed");

		expect(await taking).toBeUndefined();
		expect(cache.entries().get("main")?.value).toBe("parsed main again");
	});

	test("tells whether an entry read anything in a folder, and forgets it with the entry", () => {
		const cache = new ContentCache<string>();
		cache.put(
			"main",
			"parsed main",
			complete([article("docs/main.md", "m1"), prop("guide/page.md", "variables", "v")]),
		);

		expect([cache.readsUnder("docs"), cache.readsUnder("guide"), cache.readsUnder("doc")]).toEqual([
			true,
			true,
			false,
		]);
		cache.retain(new Set());
		expect([cache.readsUnder("docs"), cache.readsUnder("guide")]).toEqual([false, false]);
	});

	test("drops what the pass did not meet, with its place in the index", () => {
		const cache = new ContentCache<string>();
		cache.put("main", "parsed main", complete(main));
		cache.put("gone", "parsed gone", complete([article("docs/gone.md", "g1"), file("docs/t.yaml", "t1")]));

		cache.retain(new Set(["main"]));

		expect([...cache.entries().keys()]).toEqual(["main"]);
		expect(cache.dependentsOf(["docs/gone.md"])).toEqual([]);
		expect(cache.dependentsOf(["docs/t.yaml"])).toEqual(["main"]);
	});

	describe("saving", () => {
		const fileWriting = (write = jest.fn(async () => undefined)) => ({
			file: { write } as unknown as CacheFile,
			write,
		});

		test("writes the file once after a change, and not again until the next one", async () => {
			const cache = new ContentCache<string>();
			const { file, write } = fileWriting();
			cache.put("main", "parsed main", complete(main));

			await cache.saveTo(file, "v1");
			await cache.saveTo(file, "v1");
			cache.retain(new Set());
			await cache.saveTo(file, "v1");

			expect(write.mock.calls).toEqual([
				["v1", new Map([["main", { value: "parsed main", dependencies: main }]])],
				["v1", new Map()],
			]);
		});

		test("does not write back what it read", async () => {
			const loaded = new ContentCache<string>(new Map([["main", { value: "parsed main", dependencies: main }]]));
			const { file, write } = fileWriting();

			await loaded.saveTo(file, "v1");

			expect(write).not.toHaveBeenCalled();
			expect(loaded.dependentsOf(["docs/main.md"])).toEqual(["main"]);
		});

		test("writes again after a write that failed", async () => {
			const cache = new ContentCache<string>();
			const { file, write } = fileWriting(
				jest.fn().mockRejectedValueOnce(new Error("disk full")).mockResolvedValue(undefined),
			);
			cache.put("main", "parsed main", complete(main));

			await expect(cache.saveTo(file, "v1")).rejects.toThrow("disk full");
			await cache.saveTo(file, "v1");

			expect(write).toHaveBeenCalledTimes(2);
		});
	});
});
