import type FileProvider from "@core/FileProvider/model/FileProvider";
import Path from "@core/FileProvider/Path/Path";
import DocCreator from "@ext/git/core/Diff/logic/test/utils/DocCreator";
import ConflictManifestProvider from "@ext/git/core/GitConflict/ConflictManifestProvider";
import ingestArticleConflict from "@ext/git/core/GitConflict/logic/ingestArticleConflict";
import type { ArticleConflictRecord } from "@ext/git/core/GitConflict/model/ArticleConflict";
import { getSchema } from "@ext/markdown/core/edit/logic/Prosemirror/schema";
import type { JSONContent } from "@tiptap/core";

const schema = getSchema();
const root = new Path("ingest-test");
const REPO_PATH = "article.md";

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

const record = (overrides: Partial<ArticleConflictRecord> = {}): ArticleConflictRecord => ({
	base: { oid: "base-oid", path: REPO_PATH },
	incoming: { oid: "incoming-oid", path: REPO_PATH },
	incomingCommit: {
		authorEmail: "incoming@example.com",
		authorName: "Incoming Author",
		oid: "commit-oid",
		timestamp: 1_789_718_400,
	},
	mineFallback: { oid: "mine-oid", path: REPO_PATH },
	operationId: "operation-1",
	properties: [],
	path: REPO_PATH,
	unresolvedCount: 1,
	...overrides,
});

const parseParagraphs = async (markdown: string): Promise<JSONContent> => ({
	content: markdown
		.split(/\n{2,}/)
		.map((block) => block.trim())
		.filter(Boolean)
		.map((text) => DocCreator.p(text)),
	type: "doc",
});

const texts = (content: JSONContent[] | undefined) =>
	(content ?? []).map((node) => schema.nodeFromJSON(node).textContent);

const WORKING_COPY = [
	"First",
	"",
	"<<<<<<< HEAD",
	"Second, mine",
	"=======",
	"Second, incoming",
	">>>>>>> origin/master",
	"",
	"Third",
	"",
	"Fourth, mine",
].join("\n");

let files: Map<string, string>;
let manifest: ConflictManifestProvider;

const ingest = (workingCopy: string, conflict = record()) =>
	ingestArticleConflict(workingCopy, conflict, manifest, parseParagraphs, schema, () => true);

describe("ingestArticleConflict", () => {
	beforeEach(() => {
		const memory = memoryFileProvider();
		files = memory.files;
		manifest = new ConflictManifestProvider(root, memory.fp);
		files.set(blob("base-oid"), "First\n\nSecond\n\nThird\n\nFourth");
		files.set(blob("incoming-oid"), "First\n\nSecond, incoming\n\nThird\n\nFourth");
		files.set(blob("mine-oid"), "First\n\nSecond, mine\n\nThird\n\nFourth, mine");
	});

	test("puts a conflict node where the sides disagree and applies the rest", async () => {
		const ingested = await ingest(WORKING_COPY);

		expect(ingested.doc.content.map((node) => node.type)).toEqual([
			"paragraph",
			"gitConflict",
			"paragraph",
			"paragraph",
		]);
		expect(texts([ingested.doc.content[0], ingested.doc.content[2], ingested.doc.content[3]])).toEqual([
			"First",
			"Third",
			"Fourth, mine",
		]);
		expect(ingested.conflicts).toBe(1);
	});

	test("names the sides the way git named them", async () => {
		const ingested = await ingest(WORKING_COPY);
		const sides = ingested.doc.content[1].content;

		expect(sides.map((side) => side.attrs.label)).toEqual(["HEAD", "", "origin/master"]);
	});

	test("reads my side out of the working copy when the parser makes a node of it", async () => {
		const withNode = async (markdown: string) =>
			markdown === WORKING_COPY
				? {
						content: [
							DocCreator.p("First"),
							{
								attrs: { raw: "", resolution: null },
								content: [
									{
										attrs: { kind: "mine", label: "HEAD" },
										content: [DocCreator.p("Second, mine")],
										type: "gitConflictMineSide",
									},
									{
										attrs: { kind: "incoming", label: "origin/master" },
										content: [DocCreator.p("Second, incoming")],
										type: "gitConflictIncomingSide",
									},
								],
								type: "gitConflict",
							},
							DocCreator.p("Third"),
							DocCreator.p("Fourth, mine"),
						],
						type: "doc",
					}
				: parseParagraphs(markdown);

		const ingested = await ingestArticleConflict(WORKING_COPY, record(), manifest, withNode, schema, () => true);

		expect(ingested.mineFrom).toBe("working-copy");
		expect(ingested.conflicts).toBe(1);
	});

	/**
	 * A stash replay writes the side that arrived on top, under `Updated upstream`, and mine below.
	 * Labels taken by position would name my text as the repository's, and the next parse of the file
	 * would believe them.
	 */
	test("names the sides by role when the markers come from a stash replay", async () => {
		const stashed = [
			"First",
			"",
			"<<<<<<< Updated upstream",
			"Second, incoming",
			"=======",
			"Second, mine",
			">>>>>>> Stashed changes",
			"",
			"Third",
			"",
			"Fourth, mine",
		].join("\n");

		const ingested = await ingest(stashed);
		const sides = ingested.doc.content[1].content;

		expect(sides.map((side) => [side.attrs.kind, side.attrs.label])).toEqual([
			["mine", "Stashed changes"],
			["base", ""],
			["incoming", "Updated upstream"],
		]);
	});

	describe("properties", () => {
		const withProps = (props: string, body: string) => `---\n${props}\n---\n\n${body}\n`;

		beforeEach(() => {
			files.set(blob("base-oid"), withProps("description: Base\ntitle: Base", "First\n\nSecond\n\nThird"));
			files.set(
				blob("incoming-oid"),
				withProps("description: Theirs\ntitle: Theirs", "First\n\nSecond\n\nThird"),
			);
			files.set(blob("mine-oid"), withProps("description: Base\ntitle: Mine", "First\n\nSecond\n\nThird"));
		});

		test("takes the properties of the side that changed them and disputes the rest", async () => {
			const workingCopy = withProps("description: Base\ntitle: Mine", "First\n\nSecond\n\nThird");

			const ingested = await ingest(workingCopy);

			expect(ingested.props).toEqual({ description: "Theirs", title: "Mine" });
			expect(ingested.properties).toEqual([{ incoming: "Theirs", key: "title", mine: "Mine" }]);
		});

		test("takes my side of the property block out of the markers git wrote into it", async () => {
			const workingCopy = [
				"---",
				"<<<<<<< HEAD",
				"title: Mine",
				"=======",
				"title: Theirs",
				">>>>>>> origin/master",
				"---",
				"",
				"First",
				"",
				"Second",
				"",
				"Third",
			].join("\n");

			const ingested = await ingest(workingCopy);

			expect(ingested.minePropsFrom).toBe("working-copy");
			expect(ingested.props).toMatchObject({ title: "Mine" });
		});
	});

	// Both sides added an article at one path: no ancestor, and what each wrote is in dispute.
	test("puts two articles added at one path in conflict with each other", async () => {
		files.set(blob("mine-oid"), "Only mine");
		files.set(blob("incoming-oid"), "Only theirs");
		const workingCopy = ["<<<<<<< HEAD", "Only mine", "=======", "Only theirs", ">>>>>>> origin/master"].join("\n");

		const ingested = await ingest(workingCopy, record({ base: null }));

		expect(ingested?.conflicts).toBe(1);
		expect(ingested?.doc.content?.map((node) => node.type)).toEqual(["gitConflict"]);
	});

	test("gives nothing when my side cannot be recovered", async () => {
		files.delete(blob("mine-oid"));

		expect(await ingest(WORKING_COPY, record({ mineFallback: null }))).toBeNull();
	});

	test("counts resolved conflict nodes accurately when frozen blobs contain pre-existing markers", async () => {
		const preExistingConflictBlob = [
			"First",
			"",
			"<<<<<<< Updated upstream",
			"Old mine",
			"=======",
			"Old incoming",
			">>>>>>> Stashed changes",
		].join("\n");
		files.set(blob("base-oid"), "First\n\nSecond");
		files.set(blob("mine-oid"), preExistingConflictBlob);
		files.set(blob("incoming-oid"), "First\n\nNew incoming");

		const workingCopy = [
			"First",
			"",
			"<<<<<<< HEAD",
			"<<<<<<< Updated upstream",
			"Old mine",
			"=======",
			"Old incoming",
			">>>>>>> Stashed changes",
			"=======",
			"New incoming",
			">>>>>>> origin/master",
		].join("\n");

		const parseWithMarkers = async (markdown: string): Promise<JSONContent> => {
			if (!markdown.includes("<<<<<<< Updated upstream")) return parseParagraphs(markdown);
			return {
				content: [
					DocCreator.p("First"),
					{
						attrs: { raw: "", resolution: null },
						content: [
							{
								attrs: { author: null, date: null, kind: "mine", label: "HEAD", raw: "" },
								content: [DocCreator.p("Old mine")],
								type: "gitConflictMineSide",
							},
							{
								attrs: { author: null, date: null, kind: "incoming", label: "theirs", raw: "" },
								content: [DocCreator.p("Old incoming")],
								type: "gitConflictIncomingSide",
							},
						],
						type: "gitConflict",
					},
				],
				type: "doc",
			};
		};

		const ingested = await ingestArticleConflict(
			workingCopy,
			record(),
			manifest,
			parseWithMarkers,
			schema,
			() => true,
		);

		expect(ingested).not.toBeNull();
		expect(ingested?.conflicts).toBe(1);
		expect(() => schema.nodeFromJSON(ingested?.doc).check()).not.toThrow();
	});
});
