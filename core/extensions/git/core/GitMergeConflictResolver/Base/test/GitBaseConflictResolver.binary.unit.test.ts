import DFPIOError from "@core/FileProvider/DiskFileProvider/DFPIOError";
import type FileProvider from "@core/FileProvider/model/FileProvider";
import Path from "@core/FileProvider/Path/Path";
import type FileStructure from "@core/FileStructue/FileStructure";
import type GitMergeResult from "@ext/git/actions/MergeConflictHandler/model/GitMergeResult";
import GitMergeStatus from "@ext/git/actions/MergeConflictHandler/model/GitMergeStatus";
import type Repository from "@ext/git/core/Repository/Repository";
import type { RepositoryMergeConflictState } from "@ext/git/core/Repository/state/RepositoryState";
import GitBaseConflictResolver from "../GitBaseConflictResolver";

const CONFLICT_TEXT = "<<<<<<< ours\na\n=======\nb\n>>>>>>> theirs\n";
const BINARY_MINE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x00, 0x01]);
const BINARY_INCOMING = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x00, 0x02]);

const createResolver = ({
	disk = {},
	snapshots = {},
	hasManifest = true,
}: {
	disk?: Record<string, Buffer | undefined>;
	snapshots?: Record<string, Buffer | undefined | Error>;
	hasManifest?: boolean;
}) => {
	const files = new Map<string, Buffer | undefined>(Object.entries(disk));
	const write = jest.fn(async (p: Path, data: string | Buffer) => {
		files.set(p.value, typeof data === "string" ? Buffer.from(data, "utf8") : data);
	});
	const del = jest.fn(async (p: Path) => {
		files.delete(p.value);
	});
	const fp = {
		delete: del,
		exists: jest.fn(async (p: Path) => files.has(p.value)),
		read: jest.fn(async (p: Path) => files.get(p.value)?.toString("utf8") ?? ""),
		readAsBinary: jest.fn(async (p: Path) => files.get(p.value)),
		write,
	} as unknown as FileProvider;

	const conflictManifest = hasManifest
		? {
				readSnapshotAsBinary: jest.fn(async (side: { oid: string }) => {
					const value = snapshots[side.oid];
					if (value instanceof Error) throw value;
					return value;
				}),
			}
		: undefined;

	const repo = { conflictManifest } as unknown as Repository;
	const resolver = new GitBaseConflictResolver(repo, fp, new Path("repo"));

	return { del, files, fp, resolver, write };
};

describe("GitBaseConflictResolver binary conflict support", () => {
	test("marks disk-binary files as binary and skips markdown parsing", async () => {
		const { resolver } = createResolver({ disk: { "repo/image.png": BINARY_MINE } });
		const parseMarkdown = jest.fn(() => ({ props: { title: "Should not run" } }));
		const fs = { parseMarkdown } as unknown as FileStructure;
		const conflicts: GitMergeResult[] = [{ path: "image.png", status: GitMergeStatus.BothModified }];

		const result = await resolver.convertToMergeResultContent(conflicts, fs);

		expect(result).toEqual([
			{
				content: "",
				isBinary: true,
				path: "image.png",
				status: GitMergeStatus.BothModified,
				title: "",
			},
		]);
		expect(parseMarkdown).not.toHaveBeenCalled();
	});

	test("marks conflict as binary when a frozen snapshot is binary even if disk file is absent", async () => {
		const { resolver } = createResolver({
			snapshots: { "incoming-bin": BINARY_INCOMING },
		});
		const conflicts: GitMergeResult[] = [
			{
				incoming: { oid: "incoming-bin", path: "file.bin" },
				mineFallback: null,
				path: "file.bin",
				status: GitMergeStatus.DeletedByUs,
			},
		];

		const result = await resolver.convertToMergeResultContent(conflicts);

		expect(result[0].isBinary).toBe(true);
		expect(result[0].content).toBe("");
	});

	test("decodes text files and ignores ENOENT snapshots", async () => {
		const enoent = new DFPIOError({ code: "ENOENT", message: "missing", name: "ENOENT" });
		const { resolver } = createResolver({
			disk: { "repo/doc.md": Buffer.from("---\ntitle: Doc\n---\nbody") },
			snapshots: { "incoming-txt": enoent, "mine-txt": undefined },
		});
		const parseMarkdown = jest.fn(() => ({ props: { title: "Doc" } }));
		const fs = { parseMarkdown } as unknown as FileStructure;
		const conflicts: GitMergeResult[] = [
			{
				incoming: { oid: "incoming-txt", path: "doc.md" },
				mineFallback: { oid: "mine-txt", path: "doc.md" },
				path: "doc.md",
				status: GitMergeStatus.BothModified,
			},
		];

		const result = await resolver.convertToMergeResultContent(conflicts, fs);

		expect(result[0].isBinary).toBeUndefined();
		expect(result[0].content).toBe("---\ntitle: Doc\n---\nbody");
		expect(result[0].title).toBe("Doc");
		expect(parseMarkdown).toHaveBeenCalledTimes(1);
	});

	test("keeps merge state valid for binary-only conflicts without text markers", async () => {
		const { resolver } = createResolver({ disk: { "repo/image.png": BINARY_MINE } });

		await expect(
			resolver.isMergeStateValidate([{ path: "image.png", status: GitMergeStatus.BothModified }]),
		).resolves.toBe(true);
	});

	test("validates text files alongside binary files in isMergeStateValidate", async () => {
		const { resolver } = createResolver({
			disk: {
				"repo/doc.md": Buffer.from(CONFLICT_TEXT),
				"repo/image.png": BINARY_MINE,
			},
		});

		await expect(
			resolver.isMergeStateValidate([
				{ path: "image.png", status: GitMergeStatus.BothModified },
				{ path: "doc.md", status: GitMergeStatus.BothModified },
			]),
		).resolves.toBe(true);

		const resolvedText = createResolver({
			disk: {
				"repo/doc.md": Buffer.from("resolved text"),
				"repo/image.png": BINARY_MINE,
			},
		});
		await expect(
			resolvedText.resolver.isMergeStateValidate([
				{ path: "image.png", status: GitMergeStatus.BothModified },
				{ path: "doc.md", status: GitMergeStatus.BothModified },
			]),
		).resolves.toBe(false);
	});

	test("resolves binary conflict by writing the chosen frozen snapshot", async () => {
		const { resolver, write } = createResolver({
			disk: { "repo/image.png": BINARY_MINE },
			snapshots: { "incoming-oid": BINARY_INCOMING, "mine-oid": BINARY_MINE },
		});
		const state: RepositoryMergeConflictState = {
			data: {
				conflictFiles: [
					{
						incoming: { oid: "incoming-oid", path: "image.png" },
						mineFallback: { oid: "mine-oid", path: "image.png" },
						path: "image.png",
						status: GitMergeStatus.BothModified,
					},
				],
				deleteAfterMerge: false,
				reverseMerge: false,
				squash: false,
				theirs: "main",
			},
			value: "mergeConflict",
		};

		await resolver.resolveConflictedFiles(
			[{ content: "", isBinary: true, path: "image.png", resolvedSide: "incoming" }],
			state,
		);

		expect(write).toHaveBeenCalledWith(new Path("repo/image.png"), BINARY_INCOMING);
	});

	test("deletes binary file when chosen frozen side is null", async () => {
		const { del, resolver, write } = createResolver({
			disk: { "repo/image.png": BINARY_MINE },
			snapshots: { "mine-oid": BINARY_MINE },
		});
		const state: RepositoryMergeConflictState = {
			data: {
				conflictFiles: [
					{
						incoming: null,
						mineFallback: { oid: "mine-oid", path: "image.png" },
						path: "image.png",
						status: GitMergeStatus.DeletedByThem,
					},
				],
				deleteAfterMerge: false,
				reverseMerge: false,
				squash: false,
				theirs: "main",
			},
			value: "mergeConflict",
		};

		await resolver.resolveConflictedFiles(
			[{ content: "", isBinary: true, path: "image.png", resolvedSide: "incoming" }],
			state,
		);

		expect(del).toHaveBeenCalledWith(new Path("repo/image.png"));
		expect(write).not.toHaveBeenCalled();
	});

	test("throws when binary snapshot is unavailable or resolvedSide is missing", async () => {
		const { del, resolver, write } = createResolver({
			disk: { "repo/image.png": BINARY_MINE },
			snapshots: { "incoming-oid": undefined },
		});
		const state: RepositoryMergeConflictState = {
			data: {
				conflictFiles: [
					{
						incoming: { oid: "incoming-oid", path: "image.png" },
						mineFallback: { oid: "mine-oid", path: "image.png" },
						path: "image.png",
						status: GitMergeStatus.BothModified,
					},
				],
				deleteAfterMerge: false,
				reverseMerge: false,
				squash: false,
				theirs: "main",
			},
			value: "mergeConflict",
		};

		await expect(
			resolver.resolveConflictedFiles(
				[{ content: "", isBinary: true, path: "image.png", resolvedSide: "incoming" }],
				state,
			),
		).rejects.toThrow("Cannot resolve conflict for image.png: frozen snapshot unavailable");

		await expect(
			resolver.resolveConflictedFiles([{ content: "", isBinary: true, path: "image.png" }], state),
		).rejects.toThrow("Cannot resolve binary conflict for image.png");

		expect(write).not.toHaveBeenCalled();
		expect(del).not.toHaveBeenCalled();
	});

	test("resolves mixed text and binary files together", async () => {
		const { resolver, write } = createResolver({
			disk: { "repo/doc.md": Buffer.from(CONFLICT_TEXT), "repo/image.png": BINARY_MINE },
			snapshots: { "mine-oid": BINARY_MINE },
		});
		const state: RepositoryMergeConflictState = {
			data: {
				conflictFiles: [
					{
						incoming: { oid: "incoming-oid", path: "image.png" },
						mineFallback: { oid: "mine-oid", path: "image.png" },
						path: "image.png",
						status: GitMergeStatus.BothModified,
					},
					{
						path: "doc.md",
						status: GitMergeStatus.BothModified,
					},
				],
				deleteAfterMerge: false,
				reverseMerge: false,
				squash: false,
				theirs: "main",
			},
			value: "mergeConflict",
		};

		await resolver.resolveConflictedFiles(
			[
				{ content: "", isBinary: true, path: "image.png", resolvedSide: "mine" },
				{ content: "merged text", path: "doc.md" },
			],
			state,
		);

		expect(write).toHaveBeenCalledWith(new Path("repo/image.png"), BINARY_MINE);
		expect(write).toHaveBeenCalledWith(new Path("repo/doc.md"), "merged text");
	});

	test("isMergeStateValidate keeps mixed text-on-disk vs binary-snapshot conflict valid", async () => {
		const { resolver } = createResolver({
			disk: { "repo/mixed.dat": Buffer.from("plain text without markers") },
			snapshots: { "incoming-bin": BINARY_INCOMING },
		});
		const files: GitMergeResult[] = [
			{
				incoming: { oid: "incoming-bin", path: "mixed.dat" },
				mineFallback: { oid: "mine-txt", path: "mixed.dat" },
				path: "mixed.dat",
				status: GitMergeStatus.BothModified,
			},
		];

		await expect(resolver.isMergeStateValidate(files)).resolves.toBe(true);
	});
});
