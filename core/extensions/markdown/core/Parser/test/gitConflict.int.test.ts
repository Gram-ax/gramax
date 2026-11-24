import getApp from "@app/node/app";
import { Syntax } from "@ext/markdown/core/edit/logic/Formatter/Formatters/typeFormats/model/Syntax";
import { getParserTestData } from "./getParserTestData";

const CONFLICT = "<<<<<<< Updated upstream\nHello\n=======\nBye\n>>>>>>> Stashed changes\n";
const FENCE = "```";

// The app, the catalog and the parser boot on first use. A cold boot on a loaded machine outruns
// the per-test timeout, so it is paid once here, with room, and every test times only itself.
beforeAll(async () => {
	await getParserTestData();
}, 60_000);

describe("Git conflict in an article", () => {
	const parse = async (content: string) => {
		const { parseContext, parser } = await getParserTestData();
		return (await parser.parse(content, parseContext)).editTree;
	};

	const format = async (editTree: unknown) => {
		const { parseContext } = await getParserTestData();
		const app = await getApp();
		return app.formatter.render(editTree as never, parseContext);
	};

	test("parses both versions into a persistent article conflict node", async () => {
		const editTree = await parse(CONFLICT);

		expect(editTree.content).toHaveLength(1);
		expect(editTree.content[0]).toMatchObject({
			type: "gitConflict",
			attrs: { raw: CONFLICT.trimEnd() },
			content: [
				{
					type: "gitConflictMineSide",
					attrs: { kind: "mine", label: "Stashed changes", raw: "Bye" },
					content: [{ type: "paragraph", content: [{ type: "text", text: "Bye" }] }],
				},
				{
					type: "gitConflictIncomingSide",
					attrs: { kind: "incoming", label: "Updated upstream", raw: "Hello" },
					content: [{ type: "paragraph", content: [{ type: "text", text: "Hello" }] }],
				},
			],
		});
	});

	test("keeps the base of a three-way conflict through parsing and writing it back", async () => {
		const withBase = "<<<<<<< HEAD\nMine\n||||||| \nBase\n=======\nIncoming\n>>>>>>> topic\n";

		const editTree = await parse(withBase);
		const sides = (editTree.content[0] as { content: { type: string; attrs: { kind: string } }[] }).content;

		expect(sides.map((side) => side.attrs.kind)).toEqual(["mine", "base", "incoming"]);
		// Git writes the empty base label as a trailing space; the formatter trims every line end, and
		// the marker needs no label to be read back as one.
		expect(await format(editTree)).toContain("|||||||\nBase\n=======");
	});

	test("classifies a complete conflicted article through editParse", async () => {
		const { parser } = await getParserTestData();
		const editTree = await parser.editParse(`# Conflict fixture

This paragraph is shared.

${CONFLICT}`);

		expect(editTree.content?.map((node) => node.type)).toContain("gitConflict");
	});

	test("writes the conflict back unchanged", async () => {
		const editTree = await parse(CONFLICT);

		expect(await format(editTree)).toEqual(CONFLICT.trimEnd());
	});

	// Both snapshots are cleared the way the editor's own plugin clears them: the side that changed
	// loses its `raw` with the conflict's, because the formatter writes a snapshot back verbatim.
	test("keeps edits made to mine without changing the incoming bytes", async () => {
		const editTree = await parse(CONFLICT);
		const mine = editTree.content[0].content[0];
		mine.content = [{ type: "paragraph", content: [{ type: "text", text: "My edited text" }] }];
		mine.attrs.raw = "";
		editTree.content[0].attrs.raw = "";

		expect(await format(editTree)).toEqual(
			"<<<<<<< Stashed changes\nMy edited text\n=======\nHello\n>>>>>>> Updated upstream",
		);
	});

	// The other half of the same rule: a side nobody touched goes back exactly as git wrote it, and
	// its own bytes are what say so — not a re-serialization of the nodes parsed out of them.
	test("writes an untouched side from the bytes it was parsed from", async () => {
		const editTree = await parse(CONFLICT);
		const incoming = editTree.content[0].content[1];
		incoming.content = [{ type: "paragraph", content: [{ type: "text", text: "Never typed here" }] }];
		editTree.content[0].attrs.raw = "";

		expect(await format(editTree)).toContain("=======\nHello\n>>>>>>>");
	});

	test("writes only the chosen content after resolution", async () => {
		const editTree = await parse(CONFLICT);
		editTree.content[0].attrs.resolution = "incoming";

		expect(await format(editTree)).toEqual("Hello");
	});

	test("keeps a conflict whose side is empty", async () => {
		const oneSideDeleted = "<<<<<<< Updated upstream\n=======\nBye\n>>>>>>> Stashed changes\n";

		const editTree = await parse(oneSideDeleted);

		expect(editTree.content[0]).toMatchObject({
			type: "gitConflict",
			content: [{ attrs: { kind: "mine", raw: "Bye" } }, { attrs: { kind: "incoming", raw: "" } }],
		});
		expect(await format(editTree)).toEqual(oneSideDeleted.trimEnd());
	});

	test("leaves the text around the conflict untouched", async () => {
		const content = `Перед конфликтом.\n\n${CONFLICT}\nПосле конфликта.\n`;

		const editTree = await parse(content);

		expect(editTree.content.map((node) => node.type)).toEqual(["paragraph", "gitConflict", "paragraph"]);
		expect(await format(editTree)).toEqual(content.trimEnd());
	});

	// A side that opens a block tag and never closes it: git cuts by lines, so a `<tabs>` whose
	// closing tag stayed on the other side arrives open. Left that way it swallows the tokens of the
	// side after it, and the whole article stops opening -- "Failed to create node tab".
	test("keeps a side that opens a block and never closes it to itself", async () => {
		const content =
			'<<<<<<< Updated upstream\nPlain text.\n=======\n<tabs>\n  <tab name="Cloud">\n    In the tab.\n>>>>>>> Stashed changes\n';

		const editTree = await parse(content);

		expect(editTree.content).toHaveLength(1);
		expect(editTree.content[0].type).toBe("gitConflict");
		const sides = editTree.content[0].content.map((side: { type: string }) => side.type);
		expect(sides).toEqual(["gitConflictMineSide", "gitConflictIncomingSide"]);
	});
});

describe("Code block without a conflict", () => {
	test("keeps conflict markers written inside it", async () => {
		const { parseContext, parser } = await getParserTestData();
		const app = await getApp();
		const documented = `${FENCE}md\n${CONFLICT}${FENCE}`;

		const editTree = (await parser.parse(documented, parseContext)).editTree;

		expect(editTree.content[0]).toMatchObject({ type: "code_block", attrs: { gitConflict: false } });
		expect(await app.formatter.render(editTree, parseContext)).toEqual(documented);
	});

	test("keeps its fences and language", async () => {
		const { parseContext, parser } = await getParserTestData();
		const app = await getApp();
		const codeBlock = "```ts\nconst a = 1;\n```";

		const editTree = (await parser.parse(codeBlock, parseContext)).editTree;

		expect(editTree.content[0]).toMatchObject({ type: "code_block", attrs: { gitConflict: false } });
		expect(await app.formatter.render(editTree, parseContext)).toEqual(codeBlock);
	});
});

// The mirror of "keeps a side that opens a block and never closes it to itself", reported from real
// use: the arriving version replaced a <tabs> block, so git's line-based cut left the reader's side
// holding orphan body lines and the </tab> / </tabs> whose opening tags went with the other side.
// `git merge-file` writes this exact text for a two-tab block whose last paragraph one side edited
// and the other replaced with prose. Angle tags round-trip under the XML syntax, so these read it.
const STRAY_CLOSE_CONFLICT = [
	"# Title",
	"",
	"Intro paragraph.",
	"",
	"Plain replacement.",
	"",
	"<<<<<<< Stashed changes",
	"    Cloud detail.",
	"  </tab>",
	'  <tab name="Server">',
	"    Server intro.",
	"",
	"    Server detail, edited.",
	"  </tab>",
	"</tabs>",
	"=======",
	"Second line.",
	">>>>>>> Updated upstream",
	"",
	"Tail.",
	"",
].join("\n");

const BALANCED_BLOCK_IN_A_SIDE = [
	"# T",
	"",
	"<<<<<<< Stashed changes",
	"<tabs>",
	'  <tab name="Cloud">',
	"    Cloud text.",
	"  </tab>",
	"</tabs>",
	"=======",
	"Other.",
	">>>>>>> Updated upstream",
	"",
	"Tail.",
	"",
].join("\n");

describe("A conflict side that closes a block it never opened", () => {
	const xmlData = () => getParserTestData("emptyArticle", { syntax: Syntax.xml });

	const parseXml = async (content: string) => {
		const { parseContext, parser } = await xmlData();
		return (await parser.parse(content, parseContext)).editTree;
	};

	const formatXml = async (editTree: unknown) => {
		const { parseContext } = await xmlData();
		const app = await getApp();
		return app.formatter.render(editTree as never, parseContext);
	};

	test("keeps the conflict a block of its own", async () => {
		const editTree = await parseXml(STRAY_CLOSE_CONFLICT);

		expect(editTree.content.map((node) => node.type)).toEqual([
			"heading",
			"paragraph",
			"paragraph",
			"gitConflict",
			"paragraph",
		]);
	});

	test("classifies the whole article through editParse", async () => {
		const { parser } = await xmlData();
		const editTree = await parser.editParse(STRAY_CLOSE_CONFLICT);

		expect(editTree.content?.map((node) => node.type)).toContain("gitConflict");
	});

	test("writes the side back exactly as git wrote it", async () => {
		const editTree = await parseXml(STRAY_CLOSE_CONFLICT);

		expect(await formatXml(editTree)).toEqual(STRAY_CLOSE_CONFLICT.trimEnd());
	});

	test("writes an untouched block inside a side back exactly as git wrote it", async () => {
		const editTree = await parseXml(BALANCED_BLOCK_IN_A_SIDE);

		expect(await formatXml(editTree)).toEqual(BALANCED_BLOCK_IN_A_SIDE.trimEnd());
	});

	test("leaves markup the parser can still read once the conflict is resolved", async () => {
		const editTree = await parseXml(STRAY_CLOSE_CONFLICT);
		editTree.content[3].attrs.resolution = "mine";

		const reparsed = await parseXml(await formatXml(editTree));

		expect(reparsed.content.map((node: { type: string }) => node.type)).not.toContain("tab");
	});
});
