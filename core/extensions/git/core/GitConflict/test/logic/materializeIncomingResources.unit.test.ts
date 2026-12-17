import type FileProvider from "@core/FileProvider/model/FileProvider";
import Path from "@core/FileProvider/Path/Path";
import materializeIncomingResources, {
	collectAcceptedIncomingResources,
} from "@ext/git/core/GitConflict/logic/materializeIncomingResources";
import type { ArticleConflictRecord } from "@ext/git/core/GitConflict/model/ArticleConflict";
import type { JSONContent } from "@tiptap/core";

const conflictDoc = (resolution: string | null, imageSrc: string): JSONContent => ({
	content: [
		{
			attrs: { raw: "", resolution },
			content: [
				{
					attrs: { author: null, date: null, kind: "mine", label: "HEAD", raw: "" },
					content: [{ type: "paragraph" }],
					type: "gitConflictMineSide",
				},
				{
					attrs: { author: null, date: null, kind: "incoming", label: "origin/master", raw: "" },
					content: [{ attrs: { src: imageSrc }, type: "image" }],
					type: "gitConflictIncomingSide",
				},
			],
			type: "gitConflict",
		},
	],
	type: "doc",
});

const makeRecord = (overrides: Partial<ArticleConflictRecord> = {}): ArticleConflictRecord => ({
	base: { oid: "base-oid", path: "old/article.md" },
	incoming: { oid: "inc-oid", path: "new/article.md" },
	incomingCommit: { authorEmail: "a@b.c", authorName: "Author", oid: "commit-oid", timestamp: 1 },
	mineFallback: { oid: "mine-oid", path: "old/article.md" },
	operationId: "op-1",
	path: "new/article.md",
	properties: [],
	unresolvedCount: 1,
	...overrides,
});

const makeFp = (initial: Record<string, Buffer> = {}) => {
	const files = new Map<string, Buffer>(Object.entries(initial));
	const fp = {
		exists: async (path: Path) => files.has(path.value),
		mkdir: jest.fn(async () => undefined),
		write: jest.fn(async (path: Path, data: Buffer | string) => {
			files.set(path.value, Buffer.isBuffer(data) ? data : Buffer.from(data));
		}),
	} as unknown as FileProvider;
	return { files, fp };
};

describe("materializeIncomingResources", () => {
	test.each(["incoming", "mine-incoming", "incoming-mine"])(
		"materializes missing incoming resource on %s resolution",
		async (resolution) => {
			const { files, fp } = makeFp();
			const bytes = Buffer.from("webp-bytes");
			const readFile = jest.fn(async () =>
				bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
			);

			const written = await materializeIncomingResources({
				fp,
				record: makeRecord(),
				repo: { gvc: { readFile } as never, path: new Path("repo") },
				tree: conflictDoc(resolution, "./pic.webp"),
			});

			expect(written).toEqual(["new/pic.webp"]);
			expect(readFile).toHaveBeenCalledWith(new Path("new/pic.webp"), { commit: "commit-oid" });
			expect(files.get("repo/new/pic.webp")).toEqual(bytes);
		},
	);

	test("does not overwrite existing files on disk", async () => {
		const existing = Buffer.from("already-on-disk");
		const { files, fp } = makeFp({ "repo/new/pic.webp": existing });
		const readFile = jest.fn();

		await materializeIncomingResources({
			fp,
			record: makeRecord(),
			repo: { gvc: { readFile } as never, path: new Path("repo") },
			tree: conflictDoc("incoming", "./pic.webp"),
		});

		expect(readFile).not.toHaveBeenCalled();
		expect(files.get("repo/new/pic.webp")).toEqual(existing);
	});

	test.each([null, "mine"])("ignores %s resolution", async (resolution) => {
		const { fp } = makeFp();
		const readFile = jest.fn();

		await materializeIncomingResources({
			fp,
			record: makeRecord(),
			repo: { gvc: { readFile } as never, path: new Path("repo") },
			tree: conflictDoc(resolution, "./pic.webp"),
		});

		expect(readFile).not.toHaveBeenCalled();
	});

	test("collects local resources across node types and ignores external URLs", () => {
		const tree: JSONContent = {
			content: [
				{
					attrs: { raw: "", resolution: "incoming" },
					content: [
						{
							attrs: { author: null, date: null, kind: "incoming", label: "origin/master", raw: "" },
							content: [
								{ attrs: { src: "./a.webp" }, type: "image" },
								{ attrs: { src: "https://example.com/x.png" }, type: "image" },
								{ attrs: { cover: "./c.png", path: "./v.mp4" }, type: "video" },
								{ attrs: { path: "./d.puml" }, type: "diagrams" },
								{
									content: [
										{
											marks: [{ attrs: { resourcePath: "./doc.pdf" }, type: "file" }],
											text: "file",
											type: "text",
										},
									],
									type: "paragraph",
								},
							],
							type: "gitConflictIncomingSide",
						},
					],
					type: "gitConflict",
				},
			],
			type: "doc",
		};

		expect(collectAcceptedIncomingResources(tree)).toEqual([
			"./a.webp",
			"./v.mp4",
			"./c.png",
			"./d.puml",
			"./doc.pdf",
		]);
	});

	test("skips writing raw LFS pointer when no pullLfs callback is available", async () => {
		const { files, fp } = makeFp();
		const pointer = Buffer.from(
			`version https://git-lfs.github.com/spec/v1\noid sha256:${"a".repeat(64)}\nsize 42\n`,
		);
		const readFile = jest.fn(async () =>
			pointer.buffer.slice(pointer.byteOffset, pointer.byteOffset + pointer.byteLength),
		);

		await materializeIncomingResources({
			fp,
			record: makeRecord(),
			repo: { gvc: { readFile } as never, path: new Path("repo") },
			tree: conflictDoc("incoming", "./lfs.webp"),
		});

		expect(files.has("repo/new/lfs.webp")).toBe(false);
	});

	test("pulls LFS object via pullLfs and writes resolved bytes", async () => {
		const { files, fp } = makeFp();
		const pointer = Buffer.from(
			`version https://git-lfs.github.com/spec/v1\noid sha256:${"a".repeat(64)}\nsize 42\n`,
		);
		const real = Buffer.from("real-lfs-bytes");
		let pulled = false;
		const pullLfs = jest.fn(async () => {
			pulled = true;
		});
		const readFile = jest.fn(async () => {
			const buf = pulled ? real : pointer;
			return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
		});

		await materializeIncomingResources({
			fp,
			pullLfs,
			record: makeRecord(),
			repo: { gvc: { readFile } as never, path: new Path("repo") },
			tree: conflictDoc("incoming", "./lfs.webp"),
		});

		expect(pullLfs).toHaveBeenCalledWith(new Path("new/lfs.webp"), "commit-oid");
		expect(files.get("repo/new/lfs.webp")).toEqual(real);
	});

	test("ignores missing resource errors but rethrows unexpected read errors", async () => {
		const { fp } = makeFp();
		const missingRead = jest.fn(async () => {
			throw Object.assign(new Error("not found"), { code: "NotFound" });
		});

		await expect(
			materializeIncomingResources({
				fp,
				record: makeRecord(),
				repo: { gvc: { readFile: missingRead } as never, path: new Path("repo") },
				tree: conflictDoc("incoming", "./missing.webp"),
			}),
		).resolves.toEqual([]);

		const brokenRead = jest.fn(async () => {
			throw new Error("disk I/O failure");
		});

		await expect(
			materializeIncomingResources({
				fp,
				record: makeRecord(),
				repo: { gvc: { readFile: brokenRead } as never, path: new Path("repo") },
				tree: conflictDoc("incoming", "./broken.webp"),
			}),
		).rejects.toThrow("disk I/O failure");
	});

	test("writes nothing when a later resource read fails", async () => {
		const { files, fp } = makeFp();
		const bytes = Buffer.from("ok-bytes");
		const readFile = jest.fn(async (path: Path) => {
			if (path.value === "new/first.webp") {
				return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
			}
			throw new Error("network down");
		});
		const tree: JSONContent = {
			content: [
				{
					attrs: { raw: "", resolution: "incoming" },
					content: [
						{
							attrs: { author: null, date: null, kind: "incoming", label: "origin/master", raw: "" },
							content: [
								{ attrs: { src: "./first.webp" }, type: "image" },
								{ attrs: { src: "./second.webp" }, type: "image" },
							],
							type: "gitConflictIncomingSide",
						},
					],
					type: "gitConflict",
				},
			],
			type: "doc",
		};

		await expect(
			materializeIncomingResources({
				fp,
				record: makeRecord(),
				repo: { gvc: { readFile } as never, path: new Path("repo") },
				tree,
			}),
		).rejects.toThrow("network down");

		expect(files.size).toBe(0);
	});
});
