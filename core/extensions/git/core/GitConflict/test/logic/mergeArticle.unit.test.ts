import DocCreator from "@ext/git/core/Diff/logic/test/utils/DocCreator";
import type { MaterializedMine } from "@ext/git/core/GitConflict/logic/materializeMine";
import mergeArticle from "@ext/git/core/GitConflict/logic/mergeArticle";
import type { ConflictSides } from "@ext/git/core/GitConflict/logic/readConflictSides";
import { getSchema } from "@ext/markdown/core/edit/logic/Prosemirror/schema";
import type { JSONContent } from "@tiptap/core";

const schema = getSchema();

/** Blank lines separate blocks — enough of a parser for the merge to work on real trees. */
const parseParagraphs = async (markdown: string): Promise<JSONContent> => ({
	content: markdown
		.split(/\n{2,}/)
		.map((block) => block.trim())
		.filter(Boolean)
		.map((text) => DocCreator.p(text)),
	type: "doc",
});

const texts = (content: JSONContent[] | undefined) =>
	(content ?? []).map((node) => node.content?.map((child) => child.text).join("") ?? "");

const sides = (overrides: Partial<ConflictSides> = {}): ConflictSides => ({
	base: "First\n\nSecond",
	incoming: "First\n\nSecond, incoming",
	...overrides,
});

const mineFrom = async (markdown: string, source: MaterializedMine["source"] = "working-copy") => ({
	doc: await parseParagraphs(markdown),
	source,
});

/** The property block is its own question; these cases are about the body. */
const noProps = { props: {}, source: "working-copy" } as const;

const knowsEvery = () => true;

describe("mergeArticle", () => {
	test("applies what each side changed on its own", async () => {
		const merged = await mergeArticle(
			sides({ base: "First\n\nSecond\n\nThird", incoming: "First\n\nSecond\n\nThird, incoming" }),
			await mineFrom("First, mine\n\nSecond\n\nThird"),
			noProps,
			parseParagraphs,
			schema,
			knowsEvery,
		);

		expect(merged.conflicts).toEqual([]);
		expect(texts(merged.doc.content)).toEqual(["First, mine", "Second", "Third, incoming"]);
	});

	test("leaves the block both sides rewrote in dispute", async () => {
		const merged = await mergeArticle(
			sides({ base: "First\n\nSecond", incoming: "First, incoming\n\nSecond" }),
			await mineFrom("First, mine\n\nSecond"),
			noProps,
			parseParagraphs,
			schema,
			knowsEvery,
		);

		expect(texts(merged.doc.content)).toEqual(["First", "Second"]);
		expect(merged.conflicts).toHaveLength(1);
		expect(texts(merged.conflicts[0].mine)).toEqual(["First, mine"]);
		expect(texts(merged.conflicts[0].incoming)).toEqual(["First, incoming"]);
	});

	test("merges the article body without its front matter", async () => {
		const withMatter = (body: string) => `---\ntitle: Article\n---\n\n${body}`;
		const merged = await mergeArticle(
			sides({ base: withMatter("First\n\nSecond"), incoming: withMatter("First\n\nSecond, incoming") }),
			await mineFrom("First, mine\n\nSecond"),
			noProps,
			parseParagraphs,
			schema,
			knowsEvery,
		);

		expect(texts(merged.doc.content)).toEqual(["First, mine", "Second, incoming"]);
	});

	// Half a tree merged is worse than no merge: the caller can fall back to the markers git wrote,
	// but it cannot notice that a side lost its second half.
	test("fails loudly when a side does not parse", async () => {
		const failing = async (markdown: string) => {
			if (markdown.includes("incoming")) throw new Error("unparseable");
			return parseParagraphs(markdown);
		};

		await expect(
			mergeArticle(sides(), await mineFrom("First, mine"), noProps, failing, schema, knowsEvery),
		).rejects.toThrow("unparseable");
	});

	test("carries over where my side was read from", async () => {
		const merged = await mergeArticle(
			sides(),
			await mineFrom("First, mine\n\nSecond", "snapshot"),
			noProps,
			parseParagraphs,
			schema,
			knowsEvery,
		);

		expect(merged.mineFrom).toBe("snapshot");
	});
});
