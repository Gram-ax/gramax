import type FileProvider from "@core/FileProvider/model/FileProvider";
import Path from "@core/FileProvider/Path/Path";
import ConflictManifestProvider from "@ext/git/core/GitConflict/ConflictManifestProvider";
import type { ArticleConflictRecord } from "@ext/git/core/GitConflict/model/ArticleConflict";

const path = (value: string) => new Path(value);
const root = path("conflict-manifest-test");

const memoryFileProvider = () => {
	const files = new Map<string, string>();
	const metrics = { deletes: 0, exists: 0, moves: 0, reads: 0, writes: 0 };
	const fp = {
		delete: async (file: Path) => {
			metrics.deletes++;
			if (!files.delete(file.value)) throw Object.assign(new Error("not found"), { code: "NotFound" });
		},
		move: async (from: Path, to: Path) => {
			metrics.moves++;
			const content = files.get(from.value);
			if (content === undefined) throw Object.assign(new Error("not found"), { code: "NotFound" });
			files.delete(from.value);
			files.set(to.value, content);
		},
		exists: async (file: Path) => {
			metrics.exists++;
			return files.has(file.value);
		},
		readdir: async (directory: Path) => {
			const prefix = `${directory.value}/`;
			return [...files.keys()].filter((file) => file.startsWith(prefix)).map((file) => file.slice(prefix.length));
		},
		read: async (file: Path) => {
			metrics.reads++;
			const content = files.get(file.value);
			if (content !== undefined) return content;
			throw Object.assign(new Error("not found"), { code: "NotFound" });
		},
		write: async (file: Path, content: string | Buffer) => {
			metrics.writes++;
			files.set(file.value, content.toString());
		},
	} as FileProvider;
	return { files, fp, metrics };
};

const side = (oid: string, filePath = "article.md") => ({ oid, path: filePath });
const record = (overrides: Partial<ArticleConflictRecord> = {}): ArticleConflictRecord => ({
	base: side("base-v1"),
	incoming: side("incoming-v1"),
	incomingCommit: {
		authorEmail: "incoming@example.com",
		authorName: "Incoming Author",
		oid: "commit-v1",
		timestamp: 1_789_718_400,
	},
	mineFallback: side("mine-v1"),
	operationId: "operation-1",
	path: "article.md",
	properties: [],
	unresolvedCount: 2,
	...overrides,
});

describe("ConflictManifestProvider", () => {
	let provider: ConflictManifestProvider;
	let fp: FileProvider;
	let metrics: { deletes: number; exists: number; moves: number; reads: number; writes: number };
	let files: Map<string, string>;

	beforeEach(async () => {
		({ files, fp, metrics } = memoryFileProvider());
		provider = new ConflictManifestProvider(root, fp);
	});

	test("marks the optional manifest read without an existence preflight", async () => {
		const read = jest.spyOn(fp, "read");
		await provider.read();

		expect(read).toHaveBeenCalledWith(root.join(path(".git/gramax/conflicts.json")), {
			expectedNotFound: true,
		});
		expect(metrics.reads).toBe(1);
		expect(metrics.exists).toBe(0);
	});

	test("sees conflicts another provider creates after the manifest was absent", async () => {
		await provider.read();
		await new ConflictManifestProvider(root, fp).saveConflict(record());

		expect((await provider.read()).files["article.md"]?.unresolvedCount).toBe(2);
	});

	// Rust writes `Option::None` as `null`, and one record it cannot read throws the whole manifest
	// away — every open conflict with it, and the stash the operation was holding.
	test("reads a record whose per-path commit is null, the way the backend writes an absent one", async () => {
		await provider.saveConflict(record());
		const path = `${root.value}/.git/gramax/conflicts.json`;
		const stored = JSON.parse(files.get(path)!);
		stored.files["article.md"].incomingChange = null;
		files.set(path, JSON.stringify(stored));

		const manifest = await new ConflictManifestProvider(root, fp).read();

		expect(manifest.files["article.md"]?.unresolvedCount).toBe(2);
	});

	const manifestPath = `${root.value}/.git/gramax/conflicts.json`;

	// A torn write or a manifest from a newer build must not take the catalog hostage: the abort path
	// reads the same file, so throwing here leaves no way out of the conflict at all.
	test("keeps the catalog workable when the manifest on disk cannot be read", async () => {
		await provider.saveConflict(record());
		files.set(manifestPath, '{"files": {"article.md": {"path": 42}}, "version": 1}');
		const reopened = new ConflictManifestProvider(root, fp);

		const manifest = await reopened.read();
		await reopened.discardAll();

		expect(manifest.files).toEqual({});
		expect(files.get(`${manifestPath}.broken`)).toContain('"path": 42');
	});

	test("replaces the manifest by moving a finished file onto it", async () => {
		await provider.saveConflict(record());

		expect(metrics.moves).toBe(1);
		expect([...files.keys()]).toEqual([manifestPath]);
	});

	test("mutates the manifest another provider wrote, not the one it last saw", async () => {
		const other = new ConflictManifestProvider(root, fp);
		await provider.read();
		await other.saveConflict(record({ path: "first.md" }));

		await provider.saveConflict(record({ path: "second.md" }));

		const onDisk = await new ConflictManifestProvider(root, fp).read();
		expect(Object.keys(onDisk.files).sort()).toEqual(["first.md", "second.md"]);
	});

	// Rust freezes all three sides of every conflict in the index, including files no article record
	// ever covers. Nothing but a sweep against the manifest ever deletes those.
	test("sweeps frozen sides the manifest no longer names", async () => {
		await fp.write(root.join(path(".git/gramax/blobs/orphan")), "nobody refers to this");
		await provider.saveConflict(record());

		expect(await provider.sweepSnapshots()).toBe(1);
		expect(files.has(`${root.value}/.git/gramax/blobs/orphan`)).toBe(false);
		expect(files.has(`${root.value}/.git/gramax/blobs/base-v1`)).toBe(false);
	});

	test("keeps a frozen side a record still names when it sweeps", async () => {
		await fp.write(root.join(path(".git/gramax/blobs/base-v1")), "the base");
		await provider.saveConflict(record());

		expect(await provider.sweepSnapshots()).toBe(0);
		expect(files.get(`${root.value}/.git/gramax/blobs/base-v1`)).toBe("the base");
	});

	test("two sweeps can delete the same orphan without failing the second sweep", async () => {
		const orphan = root.join(path(".git/gramax/blobs/orphan"));
		await fp.write(orphan, "unreferenced content");
		const other = new ConflictManifestProvider(root, fp);

		const swept = await Promise.all([provider.sweepSnapshots(), other.sweepSnapshots()]);

		expect(swept[0] + swept[1]).toBe(1);
		expect(metrics.deletes).toBe(2);
		expect(await fp.exists(orphan)).toBe(false);
	});

	test("removes a conflict even if its snapshot disappears during cleanup", async () => {
		const blob = root.join(path(".git/gramax/blobs/incoming-v1"));
		await fp.write(blob, "incoming bytes");
		await provider.saveConflict(record({ base: null, mineFallback: null }));
		const other = new ConflictManifestProvider(root, fp);
		const remove = fp.delete.bind(fp);
		jest.spyOn(fp, "delete").mockImplementationOnce(async (snapshot) => {
			await other.sweepSnapshots();
			await remove(snapshot);
		});

		await provider.removeConflict("article.md");

		expect((await provider.read()).files).toEqual({});
		expect(await fp.exists(blob)).toBe(false);
	});

	test("applies multiple conflict changes with one manifest write", async () => {
		await provider.saveConflict(record({ path: "existing.md" }));
		metrics.reads = 0;
		metrics.writes = 0;

		await provider.apply({
			counts: [{ path: "existing.md", unresolvedCount: 1 }],
			upsert: [
				record({ base: side("new-base"), incoming: side("next-incoming"), path: "existing.md" }),
				record({ base: side("second-base"), path: "second.md" }),
			],
		});

		const manifest = await provider.read();
		expect(metrics.writes).toBe(1);
		expect(manifest.files["existing.md"]).toMatchObject({
			base: side("base-v1"),
			incoming: side("next-incoming"),
			unresolvedCount: 1,
		});
		expect(manifest.files["second.md"]?.base).toEqual(side("second-base"));
	});

	test("serializes concurrent mutations without losing either change", async () => {
		await Promise.all([
			provider.apply({ upsert: [record({ path: "first.md" })] }),
			provider.apply({ upsert: [record({ path: "second.md" })] }),
		]);

		expect(Object.keys((await provider.read()).files).sort()).toEqual(["first.md", "second.md"]);
	});

	test.each([-1, 1.5])("rejects invalid unresolved count %s without touching storage", async (unresolvedCount) => {
		await expect(provider.apply({ counts: [{ path: "article.md", unresolvedCount }] })).rejects.toThrow(
			"Invalid unresolved conflict count",
		);

		expect(metrics.reads).toBe(0);
		expect(metrics.writes).toBe(0);
	});

	test("continues processing mutations after a failed write", async () => {
		const write = jest.spyOn(fp, "write").mockRejectedValueOnce(new Error("disk full"));

		await expect(provider.apply({ upsert: [record({ path: "failed.md" })] })).rejects.toThrow("disk full");
		write.mockRestore();
		await provider.apply({ upsert: [record({ path: "saved.md" })] });

		expect(Object.keys((await provider.read()).files)).toEqual(["saved.md"]);
	});

	test("does not delete snapshots when persisting the manifest fails", async () => {
		const blob = root.join(path(".git/gramax/blobs/incoming-v1"));
		await fp.write(blob, "incoming bytes");
		await provider.saveConflict(record());
		const write = jest.spyOn(fp, "write").mockRejectedValueOnce(new Error("disk full"));

		await expect(provider.apply({ remove: ["article.md"] })).rejects.toThrow("disk full");
		write.mockRestore();

		expect(await fp.exists(blob)).toBeTruthy();
		expect((await provider.read()).files["article.md"]).toBeDefined();
	});

	test("does not rewrite the manifest for empty or ineffective mutations", async () => {
		await provider.saveConflict(record());
		metrics.writes = 0;

		await provider.apply({});
		await provider.apply({ counts: [{ path: "missing.md", unresolvedCount: 0 }], remove: ["missing.md"] });
		await provider.apply({ counts: [{ path: "article.md", unresolvedCount: 2 }] });

		expect(metrics.writes).toBe(0);
	});

	test("removes several conflicts and deletes each unreferenced snapshot once", async () => {
		const blobs = root.join(path(".git/gramax/blobs"));
		for (const oid of ["shared", "only-a", "only-b"]) await fp.write(blobs.join(path(oid)), `${oid} bytes`);
		await provider.apply({
			upsert: [
				record({ base: side("shared"), incoming: side("only-a"), mineFallback: side("shared"), path: "a.md" }),
				record({ base: side("shared"), incoming: side("only-b"), mineFallback: side("shared"), path: "b.md" }),
			],
		});
		metrics.deletes = 0;
		metrics.writes = 0;

		await provider.apply({ remove: ["a.md", "b.md"] });

		expect(metrics.writes).toBe(1);
		expect(metrics.deletes).toBe(3);
		expect(await fp.exists(blobs.join(path("shared")))).toBeFalsy();
		expect(await fp.exists(blobs.join(path("only-a")))).toBeFalsy();
		expect(await fp.exists(blobs.join(path("only-b")))).toBeFalsy();
	});

	test("deletes superseded round snapshots but retains the first frozen base", async () => {
		const blobs = root.join(path(".git/gramax/blobs"));
		for (const oid of ["base-v1", "incoming-v1", "mine-v1", "incoming-v2", "mine-v2"]) {
			await fp.write(blobs.join(path(oid)), `${oid} bytes`);
		}
		await provider.saveConflict(record());

		await provider.apply({
			upsert: [
				record({ base: side("other-base"), incoming: side("incoming-v2"), mineFallback: side("mine-v2") }),
			],
		});

		expect(await fp.exists(blobs.join(path("base-v1")))).toBeTruthy();
		expect(await fp.exists(blobs.join(path("incoming-v1")))).toBeFalsy();
		expect(await fp.exists(blobs.join(path("mine-v1")))).toBeFalsy();
		expect(await fp.exists(blobs.join(path("incoming-v2")))).toBeTruthy();
		expect(await fp.exists(blobs.join(path("mine-v2")))).toBeTruthy();
	});

	test("freezes the first base while updating round-dependent sides", async () => {
		await provider.saveConflict(record());
		await provider.saveConflict(
			record({
				base: side("base-v2"),
				incoming: side("incoming-v2"),
				incomingCommit: {
					authorEmail: "next@example.com",
					authorName: "Next Author",
					oid: "commit-v2",
					timestamp: 1_789_718_500,
				},
				mineFallback: side("mine-v2"),
			}),
		);

		expect((await provider.read()).files["article.md"]).toEqual(
			record({
				incoming: side("incoming-v2"),
				incomingCommit: {
					authorEmail: "next@example.com",
					authorName: "Next Author",
					oid: "commit-v2",
					timestamp: 1_789_718_500,
				},
				mineFallback: side("mine-v2"),
			}),
		);
	});

	test("round-trips nullable sides without inventing fallbacks", async () => {
		const deletion = record({ base: null, incoming: null, mineFallback: side("mine-only"), path: "deleted.md" });
		await provider.saveConflict(deletion);

		expect((await provider.read()).files["deleted.md"]).toEqual(deletion);
	});

	test("updates unresolved state without replacing frozen conflict data", async () => {
		await provider.saveConflict(record());

		await provider.setUnresolvedCount("article.md", 0);

		expect((await provider.read()).files["article.md"]).toEqual(record({ unresolvedCount: 0 }));
	});

	test("applies a count to a record upserted in the same mutation", async () => {
		await provider.apply({
			counts: [{ path: "article.md", unresolvedCount: 4 }],
			upsert: [record({ unresolvedCount: 1 })],
		});

		expect((await provider.read()).files["article.md"]?.unresolvedCount).toBe(4);
	});

	test("serializes pending operation writes and avoids rewriting missing removals", async () => {
		const operation = {
			branchNameBefore: "feature/source",
			deleteAfterMerge: false,
			incomingParentOid: "incoming-parent",
			isMergeRequest: false,
			commitHeadBefore: null,
			kind: "merge" as const,
			oursBranch: "feature/source",
			squash: false,
			stashOids: [],
			theirsBranch: "develop",
		};
		await provider.saveOperation("operation", operation);

		expect((await provider.read()).operations.operation).toEqual(operation);
		metrics.writes = 0;
		await provider.removeOperation("missing");
		expect(metrics.writes).toBe(0);

		await provider.removeOperation("operation");
		expect((await provider.read()).operations.operation).toBeUndefined();
	});

	// A second conflicting sync put its own work aside while the first conflict was still open. Writing
	// the operation again with only the new stash left the first one in `refs/stash` with nothing
	// pointing at it, and the next catalog open replayed it as a stash somebody forgot.
	test("keeps every stash an operation put aside", async () => {
		const operation = {
			branchNameBefore: null,
			commitHeadBefore: "head-before",
			deleteAfterMerge: false,
			incomingParentOid: "incoming-parent",
			isMergeRequest: false,
			kind: "stash" as const,
			oursBranch: "master",
			squash: false,
			stashOids: ["stash-first"],
			theirsBranch: "",
		};
		await provider.saveOperation("operation", operation);

		await provider.saveOperation("operation", { ...operation, stashOids: ["stash-second"] });

		expect((await provider.read()).operations.operation.stashOids).toEqual(["stash-first", "stash-second"]);
	});

	test("reads an operation written before a stash could be more than one", async () => {
		const legacy = {
			branchNameBefore: null,
			commitHeadBefore: "head-before",
			deleteAfterMerge: false,
			incomingParentOid: "incoming-parent",
			isMergeRequest: false,
			kind: "stash",
			oursBranch: "master",
			squash: false,
			stashOid: "stash-legacy",
			theirsBranch: "",
		};
		await fp.write(
			root.join(path(".git/gramax/conflicts.json")),
			JSON.stringify({ files: {}, operations: { operation: legacy }, version: 1 }),
		);

		expect((await provider.read()).operations.operation.stashOids).toEqual(["stash-legacy"]);
	});

	test("returns complete unresolved records for bulk conflict operations", async () => {
		await provider.saveConflict(record({ path: "first.md", unresolvedCount: 2 }));
		await provider.saveConflict(record({ path: "resolved.md", unresolvedCount: 0 }));

		expect(await provider.getUnresolvedConflictRecords()).toEqual([
			record({ path: "first.md", unresolvedCount: 2 }),
		]);
	});

	test("treats records written before conflict counts as unresolved", async () => {
		const legacy = record();
		const { unresolvedCount: _, ...stored } = legacy;
		await fp.write(
			root.join(path(".git/gramax/conflicts.json")),
			JSON.stringify({ files: { "article.md": stored }, operations: {}, version: 1 }),
		);

		expect((await provider.read()).files["article.md"]).toEqual(record({ unresolvedCount: 1 }));
	});

	test("removes only snapshots no longer referenced by another conflict", async () => {
		const blobs = root.join(path(".git/gramax/blobs"));
		await fp.write(blobs.join(path("shared")), "shared bytes");
		await fp.write(blobs.join(path("only-a")), "a bytes");
		await fp.write(blobs.join(path("only-b")), "b bytes");
		await provider.saveConflict(record({ base: side("shared"), incoming: side("only-a"), path: "a.md" }));
		await provider.saveConflict(record({ base: side("shared"), incoming: side("only-b"), path: "b.md" }));

		await provider.removeConflict("a.md");

		expect((await provider.read()).files["a.md"]).toBeUndefined();
		expect(await fp.exists(blobs.join(path("only-a")))).toBeFalsy();
		expect(await fp.exists(blobs.join(path("shared")))).toBeTruthy();
		expect(await fp.exists(blobs.join(path("only-b")))).toBeTruthy();
	});

	test("returns unavailable when a frozen snapshot is missing", async () => {
		expect(await provider.readSnapshot(side("missing"))).toEqual({ kind: "unavailable" });
	});

	test("reads missing manifests and snapshots without existence preflights", async () => {
		expect(await provider.read()).toEqual({ files: {}, moves: {}, operations: {}, version: 1 });
		expect(await provider.readSnapshot(side("missing"))).toEqual({ kind: "unavailable" });

		expect(metrics.reads).toBe(2);
		expect(metrics.exists).toBe(0);
	});

	test("deletes independent unreferenced snapshots concurrently", async () => {
		const blobs = root.join(path(".git/gramax/blobs"));
		for (const oid of ["base-v1", "incoming-v1", "mine-v1"]) {
			await fp.write(blobs.join(path(oid)), `${oid} bytes`);
		}
		await provider.saveConflict(record());
		let releaseDeletes: () => void;
		const deletesCanFinish = new Promise<void>((resolve) => {
			releaseDeletes = resolve;
		});
		const started: string[] = [];
		jest.spyOn(fp, "delete").mockImplementation(async (snapshot) => {
			started.push(snapshot.nameWithExtension);
			await deletesCanFinish;
		});

		const removal = provider.removeConflict("article.md");
		await new Promise((resolve) => setTimeout(resolve, 0));
		const startedBeforeRelease = [...started];
		releaseDeletes!();
		await removal;

		expect(startedBeforeRelease).toHaveLength(3);
	});

	test("names the open paths on a provider that has read nothing yet", async () => {
		// The staging guard asks this on the first write after the page is reopened, which is before
		// anything else has touched the manifest. An empty answer there stages a file that still holds
		// markers and leaves its record behind.
		await provider.saveConflict(record());
		const reopened = new ConflictManifestProvider(root, fp);

		expect([...(await reopened.openConflictPaths())]).toEqual(["article.md"]);
	});

	test("reads a record written before properties as one with none", async () => {
		const { properties, ...withoutProperties } = record();
		await fp.write(
			root.join(path(".git/gramax/conflicts.json")),
			JSON.stringify({ files: { "article.md": withoutProperties }, operations: {}, version: 1 }),
		);

		const manifest = await provider.read();

		expect(manifest.files["article.md"]!.properties).toEqual([]);
	});

	test("replaces the disputed properties of a record without touching its frozen sides", async () => {
		await provider.saveConflict(record({ properties: [{ incoming: "Theirs", key: "title", mine: "Mine" }] }));

		await provider.apply({ properties: [{ path: "article.md", properties: [] }] });

		const stored = (await provider.read()).files["article.md"]!;
		expect(stored.properties).toEqual([]);
		expect(stored.base).toEqual({ oid: "base-v1", path: "article.md" });
	});

	test("keeps the disputes of a record an upsert knows nothing about", async () => {
		// The upsert comes from the freeze, which sees three blobs and no properties; what the two
		// sides made of the block is decided afterwards, by the ingest.
		await provider.saveConflict(record());
		await provider.apply({
			properties: [{ path: "article.md", properties: [{ incoming: 2, key: "order", mine: 1 }] }],
		});

		await provider.saveConflict(record({ incoming: side("incoming-v2") }));

		const stored = (await provider.read()).files["article.md"]!;
		expect(stored.properties).toEqual([{ incoming: 2, key: "order", mine: 1 }]);
		expect(stored.incoming).toEqual({ oid: "incoming-v2", path: "article.md" });
	});

	test("keeps a record reported resolved while a property is still in dispute", async () => {
		// The staging guard reads the file and the manifest at different moments, and a property
		// conflict is exactly the case where the file loses its markers as the dispute appears.
		await provider.saveConflict(record({ properties: [{ incoming: "Theirs", key: "title", mine: "Mine" }] }));

		await provider.apply({ resolved: ["article.md"] });

		expect((await provider.read()).files["article.md"]).toBeDefined();
	});

	test("keeps a record reported resolved, with nothing left to resolve in it", async () => {
		await provider.saveConflict(record());

		await provider.apply({ resolved: ["article.md"] });

		expect((await provider.read()).files["article.md"]).toMatchObject({ unresolvedCount: 0 });
	});

	test("discards every record, pending operation and frozen side at once", async () => {
		await provider.saveConflict(record());
		await provider.saveConflict(record({ path: "other.md" }));
		await provider.saveOperation("operation-1", { kind: "merge", paths: ["article.md"], stashOids: [] } as never);

		await provider.discardAll();

		const manifest = await provider.read();
		expect(manifest.files).toEqual({});
		expect(manifest.operations).toEqual({});
		expect([...files.keys()].filter((file) => file.includes("/blobs/"))).toEqual([]);
	});

	test("keeps where a moved article came from", async () => {
		await provider.recordMoves([{ oldPath: "old.md", path: "new.md" }]);

		expect((await provider.read()).moves).toEqual({ "new.md": { oldPath: "old.md", path: "new.md" } });
	});

	test("reports the moves of the last sync and no earlier one", async () => {
		await provider.recordMoves([{ oldPath: "old.md", path: "new.md" }]);
		await provider.recordMoves([{ oldPath: "other.md", path: "elsewhere.md" }]);

		expect((await provider.read()).moves).toEqual({
			"elsewhere.md": { oldPath: "other.md", path: "elsewhere.md" },
		});
	});

	test("writes nothing when a sync moved nothing and none was known", async () => {
		const before = metrics.writes;

		await provider.recordMoves([]);

		expect(metrics.writes).toBe(before);
	});

	test("reads a manifest written before moves as one with none", async () => {
		await fp.write(root.join(path(".git/gramax/conflicts.json")), '{"version":1,"files":{},"operations":{}}');

		expect((await provider.read()).moves).toEqual({});
	});

	test("forgets the move of an article whose change has been published", async () => {
		await provider.recordMoves([
			{ oldPath: "old.md", path: "new.md" },
			{ oldPath: "other.md", path: "elsewhere.md" },
		]);

		await provider.forgetMoves(["new.md"]);

		expect(Object.keys((await provider.read()).moves)).toEqual(["elsewhere.md"]);
	});

	test("forgets every move when the whole working copy has been published", async () => {
		await provider.recordMoves([{ oldPath: "old.md", path: "new.md" }]);

		await provider.forgetMoves();

		expect((await provider.read()).moves).toEqual({});
	});

	test("writes nothing when the published paths never moved", async () => {
		await provider.recordMoves([{ oldPath: "old.md", path: "new.md" }]);
		const before = metrics.writes;

		await provider.forgetMoves(["untouched.md"]);

		expect(metrics.writes).toBe(before);
	});

	test("discards the moves of the sync being called off", async () => {
		await provider.recordMoves([{ oldPath: "old.md", path: "new.md" }]);

		await provider.discardAll();

		expect((await provider.read()).moves).toEqual({});
	});

	test("takes malformed persisted data out of the way instead of reading it", async () => {
		await fp.write(root.join(path(".git/gramax/conflicts.json")), '{"version":1,"files":{"article.md":{}}}');

		expect((await provider.read()).files).toEqual({});
		expect(files.has(`${manifestPath}.broken`)).toBe(true);
	});

	test("keeps snapshots referenced by state.json when removing a conflict", async () => {
		const blobs = root.join(path(".git/gramax/blobs"));
		for (const oid of ["base-v1", "mine-v1", "incoming-v1"]) {
			await fp.write(blobs.join(path(oid)), `${oid} bytes`);
		}
		await provider.saveConflict(record());
		await fp.write(
			root.join(path(".git/gramax/state.json")),
			JSON.stringify({
				value: "mergeConflict",
				data: {
					conflictFiles: [
						{
							path: "fallback.md",
							base: side("base-v1", "fallback.md"),
							mineFallback: side("mine-v1", "fallback.md"),
							incoming: null,
						},
					],
				},
			}),
		);

		await provider.removeConflict("article.md");

		expect(await fp.exists(blobs.join(path("base-v1")))).toBe(true);
		expect(await fp.exists(blobs.join(path("mine-v1")))).toBe(true);
		expect(await fp.exists(blobs.join(path("incoming-v1")))).toBe(false);
	});

	test("keeps snapshots referenced by state.json when sweeping", async () => {
		const blobs = root.join(path(".git/gramax/blobs"));
		await fp.write(blobs.join(path("state-base")), "state base");
		await fp.write(blobs.join(path("state-mine")), "state mine");
		await fp.write(blobs.join(path("state-incoming")), "state incoming");
		await fp.write(blobs.join(path("orphan")), "orphan");
		await fp.write(
			root.join(path(".git/gramax/state.json")),
			JSON.stringify({
				value: "stashConflict",
				data: {
					conflictFiles: [
						{
							path: "fallback.md",
							base: side("state-base", "fallback.md"),
							mineFallback: side("state-mine", "fallback.md"),
							incoming: side("state-incoming", "fallback.md"),
						},
					],
				},
			}),
		);

		expect(await provider.sweepSnapshots()).toBe(1);
		expect(await fp.exists(blobs.join(path("state-base")))).toBe(true);
		expect(await fp.exists(blobs.join(path("state-mine")))).toBe(true);
		expect(await fp.exists(blobs.join(path("state-incoming")))).toBe(true);
		expect(await fp.exists(blobs.join(path("orphan")))).toBe(false);
	});

	test("preserves snapshots when state.json is unreadable", async () => {
		const blobs = root.join(path(".git/gramax/blobs"));
		for (const oid of ["base-v1", "mine-v1", "incoming-v1", "orphan"]) {
			await fp.write(blobs.join(path(oid)), `${oid} bytes`);
		}
		await provider.saveConflict(record());
		await fp.write(root.join(path(".git/gramax/state.json")), "{broken json");

		await provider.removeConflict("article.md");
		expect(await provider.sweepSnapshots()).toBe(0);
		for (const oid of ["base-v1", "mine-v1", "incoming-v1", "orphan"]) {
			expect(await fp.exists(blobs.join(path(oid)))).toBe(true);
		}
	});
});
