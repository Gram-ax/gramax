import type FileProvider from "@core/FileProvider/model/FileProvider";
import Path from "@core/FileProvider/Path/Path";
import ConflictManifestProvider from "@ext/git/core/GitConflict/ConflictManifestProvider";
import readConflictSides from "@ext/git/core/GitConflict/logic/readConflictSides";
import type { ArticleConflictRecord } from "@ext/git/core/GitConflict/model/ArticleConflict";

const root = new Path("conflict-sides-test");

const memoryFileProvider = () => {
	const files = new Map<string, string>();
	const fp = {
		delete: async (file: Path) => void files.delete(file.value),
		exists: async (file: Path) => files.has(file.value),
		read: async (file: Path) => {
			const content = files.get(file.value);
			if (content !== undefined) return content;
			throw Object.assign(new Error("not found"), { code: "NotFound" });
		},
		write: async (file: Path, content: string | Buffer) => void files.set(file.value, content.toString()),
	} as FileProvider;
	return { files, fp };
};

const blob = (oid: string) => root.join(new Path(".git/gramax/blobs")).join(new Path(oid)).value;

const side = (oid: string) => ({ oid, path: "article.md" });
const record = (overrides: Partial<ArticleConflictRecord> = {}): ArticleConflictRecord => ({
	base: side("base-oid"),
	incoming: side("incoming-oid"),
	incomingCommit: {
		authorEmail: "incoming@example.com",
		authorName: "Incoming Author",
		oid: "commit-oid",
		timestamp: 1_789_718_400,
	},
	mineFallback: side("mine-oid"),
	operationId: "operation-1",
	properties: [],
	path: "article.md",
	unresolvedCount: 1,
	...overrides,
});

describe("readConflictSides", () => {
	let files: Map<string, string>;
	let manifest: ConflictManifestProvider;

	beforeEach(() => {
		const memory = memoryFileProvider();
		files = memory.files;
		manifest = new ConflictManifestProvider(root, memory.fp);
		files.set(blob("base-oid"), "Base text");
		files.set(blob("incoming-oid"), "Incoming text");
		files.set(blob("mine-oid"), "Mine text");
	});

	test("takes the base and the incoming side from the frozen blobs", async () => {
		expect(await readConflictSides(record(), manifest)).toEqual({ base: "Base text", incoming: "Incoming text" });
	});

	// Both sides added the article: git has no ancestor for it, and the merge starts from an empty one.
	test("takes an empty base when the conflict has no ancestor", async () => {
		expect(await readConflictSides(record({ base: null }), manifest)).toEqual({
			base: "",
			incoming: "Incoming text",
		});
	});

	test("gives nothing when a frozen base never reached the blobs", async () => {
		files.delete(blob("base-oid"));

		expect(await readConflictSides(record(), manifest)).toBeNull();
	});

	test("gives nothing when a frozen side never reached the blobs", async () => {
		files.delete(blob("incoming-oid"));

		expect(await readConflictSides(record(), manifest)).toBeNull();
	});
});
