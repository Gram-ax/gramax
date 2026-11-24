import DiagramType from "@core/components/Diagram/DiagramType";
import { Syntax } from "@ext/markdown/core/edit/logic/Formatter/Formatters/typeFormats/model/Syntax";
import { getParserTestData } from "@ext/markdown/core/Parser/test/getParserTestData";

/**
 * The comment lives in the article file only as a wrapper around the commented piece.
 * Lose the wrapper and the comment body in `<article>.comments.yaml` is orphaned — silently.
 * Every form the wrapper may take is listed here, and every one of them must survive
 * markdown -> editor -> markdown untouched.
 */

type FormCase = {
	/** what the form is, as a sentence */
	name: string;
	/** canonical shape in an XML catalog */
	xml: string;
	/** canonical shape in a Legacy catalog; omitted when the form has no legacy shape */
	legacy?: string;
};

const FORMS: FormCase[] = [
	{
		name: "a comment on a text fragment is one inline tag",
		xml: `<comment id="1">фраза</comment>`,
		legacy: `[comment:1]фраза[/comment]`,
	},
	{
		name: "a comment inside a paragraph keeps the text around it",
		xml: `текст <comment id="1">фраза</comment> еще текст`,
		legacy: `текст [comment:1]фраза[/comment] еще текст`,
	},
	{
		name: "a comment across a paragraph boundary repeats its id in both paragraphs",
		xml: `начало <comment id="1">хвост первого</comment>\n\n<comment id="1">голова второго</comment> конец`,
		legacy: `начало [comment:1]хвост первого[/comment]\n\n[comment:1]голова второго[/comment] конец`,
	},
	{
		// an icon stores its comment as a node attribute so its node view can draw the highlight; the
		// serializer closes the wrapper where the mark run ends, so the comment used to come out in
		// three pieces around one id
		name: "a comment that runs across an icon stays one wrapper",
		xml: `<comment id="1">в <icon code="check" /> в</comment>`,
		legacy: `[comment:1]в [icon:check] в[/comment]`,
	},
	{
		name: "a comment around an icon alone stays one wrapper",
		xml: `<comment id="1"><icon code="check" /></comment>`,
		legacy: `[comment:1][icon:check][/comment]`,
	},
	{
		// a resized image carries `{width=… height=…}`, which leaves an empty text token behind it;
		// counting that token as content dropped the wrapper and lost the comment on the next save
		name: "a comment around a resized image keeps the wrapper and the size",
		xml: `<comment id="1">![](./img.jpeg){width=424px height=256px}</comment>`,
		legacy: `[comment:1]![](./img.jpeg){width=424px height=256px}[/comment]`,
	},
	{
		name: "a comment around an image stays on one line",
		xml: `<comment id="1">![](./img.jpeg)</comment>`,
		legacy: `[comment:1]![](./img.jpeg)[/comment]`,
	},
	{
		name: "a comment around a block element stays on one line",
		xml: `<comment id="1"><openapi src="./api.yaml" /></comment>`,
	},
	{
		name: "a comment around an inline element stays on one line",
		xml: `<comment id="1"><icon code="check" /></comment>`,
	},
	{
		name: "a comment around a code block is a container: no blank lines at its tags, the fence one level deeper",
		xml: '<comment id="1">\n  ```ts\n  код\n    с отступом\n\n  после пустой строки\n  ```\n</comment>',
		// Legacy writes its own containers flat, the comment wrapper keeps the indent: it still reads back as code
		legacy: "[comment:1]\n  ```ts\n  код\n    с отступом\n\n  после пустой строки\n  ```\n[/comment]",
	},
	{
		name: "a comment around a diagram written in the article is a container",
		xml: '<comment id="1">\n  ```mermaid\n  graph TD\n  ```\n</comment>',
	},
	{
		name: "a comment over several blocks repeats its id in each of them",
		xml: `<comment id="1">первый абзац</comment>\n\n<comment id="1"><openapi src="./api.yaml" /></comment>`,
	},
	{
		name: "a comment around a note is a container: no blank lines at its tags, the note one level deeper",
		xml: '<comment id="w0Lzk">\n  <note type="info">\n    фываф\n  </note>\n</comment>',
		legacy: "[comment:w0Lzk]\n  :::info\n\n  фываф\n\n  :::\n[/comment]",
	},
	{
		name: "a comment over a note and a code block repeats its id around each of them",
		xml: '<comment id="1">\n  <note>\n    текст\n  </note>\n</comment>\n\n<comment id="1">\n  ```ts\n  код\n  ```\n</comment>',
	},
	{
		name: "a comment around a note keeps the note's own blocks, lists and tables included",
		xml: '<comment id="1">\n  <note>\n    Абзац.\n\n    - первый\n    - второй\n\n    | a | b |\n    |---|---|\n    | 1 | 2 |\n  </note>\n</comment>',
	},
	{
		name: "a comment over inline code keeps the code intact",
		xml: '<comment id="1">аб`код`вг</comment>',
		legacy: "[comment:1]аб`код`вг[/comment]",
	},
	{
		name: "a comment over a link is one tag outside the link",
		xml: `<comment id="1">аб[сс](u)вг</comment>`,
		legacy: `[comment:1]аб[сс](u)вг[/comment]`,
	},
];

/** Forms that are no longer written but must keep being read. */
const LEGACY_FORMS: { name: string; from: string; toXml: string }[] = [
	{
		name: "the old three-line legacy wrapper around a block",
		from: `[comment:1]\n\n![](./img.jpeg)\n\n[/comment]`,
		toXml: `<comment id="1">![](./img.jpeg)</comment>`,
	},
	{
		name: "the old three-line xml wrapper around a block",
		from: `<comment id="1">\n\n![](./img.jpeg)\n\n</comment>`,
		toXml: `<comment id="1">![](./img.jpeg)</comment>`,
	},
	{
		name: "a wrapper glued to the code fence gets its body indented",
		from: '<comment id="1">\n```ts\nкод\n```\n</comment>',
		toXml: '<comment id="1">\n  ```ts\n  код\n  ```\n</comment>',
	},
	{
		name: "the wrapper with blank lines inside, written before the standard, becomes a container",
		from: '<comment id="w0Lzk">\n\n<note type="info">\n  фываф\n</note>\n\n</comment>',
		toXml: '<comment id="w0Lzk">\n  <note type="info">\n    фываф\n  </note>\n</comment>',
	},
	{
		name: "a code block in the wrapper with blank lines inside keeps its lines",
		from: '<comment id="1">\n\n```ts\nкод\n  с отступом\n\nпосле пустой строки\n```\n\n</comment>',
		toXml: '<comment id="1">\n  ```ts\n  код\n    с отступом\n\n  после пустой строки\n  ```\n</comment>',
	},
	{
		name: "a wrapper glued to a note, without indentation, becomes a container",
		from: '<comment id="1">\n<note>\nтекст\n</note>\n</comment>',
		toXml: '<comment id="1">\n  <note>\n    текст\n  </note>\n</comment>',
	},
	{
		name: "a wrapper glued to a diagram fence becomes a container",
		from: '<comment id="1">\n```mermaid\ngraph TD\n```\n</comment>',
		toXml: '<comment id="1">\n  ```mermaid\n  graph TD\n  ```\n</comment>',
	},
	{
		name: "a wrapper glued to a note holding a list and a table reads them all",
		from: '<comment id="1">\n<note>\nАбзац.\n\n- первый\n- второй\n\n| a | b |\n|---|---|\n| 1 | 2 |\n</note>\n</comment>',
		toXml: '<comment id="1">\n  <note>\n    Абзац.\n\n    - первый\n    - второй\n\n    | a | b |\n    |---|---|\n    | 1 | 2 |\n  </note>\n</comment>',
	},
	{
		name: "an image in a wrapper on lines of its own goes back onto the wrapper's line",
		from: '<comment id="1">\n  ![](./img.jpeg)\n</comment>',
		toXml: '<comment id="1">![](./img.jpeg)</comment>',
	},
	{
		name: "the old nested wrappers with blank lines inside become nested containers",
		from: '<comment id="1">\n\n<note>\n  <comment id="2">\n\n  ```ts\n  код\n  ```\n\n  </comment>\n</note>\n\n</comment>',
		toXml: '<comment id="1">\n  <note>\n    <comment id="2">\n      ```ts\n      код\n      ```\n    </comment>\n  </note>\n</comment>',
	},
	{
		name: "the old legacy wrapper around a code block with blank lines inside becomes a container",
		from: "[comment:1]\n\n```ts\nкод\n```\n\n[/comment]",
		toXml: '<comment id="1">\n  ```ts\n  код\n  ```\n</comment>',
	},
	{
		name: "a single wrapper around several blocks becomes one wrapper per block",
		from: `<comment id="1">\n\nпервый абзац\n\n<openapi src="./api.yaml"/>\n\n</comment>`,
		toXml: `<comment id="1">первый абзац</comment>\n\n<comment id="1"><openapi src="./api.yaml" /></comment>`,
	},
];

const roundTrip = async (markdown: string, syntax: Syntax) => {
	const { parser, formatter, parseContext } = await getParserTestData("emptyArticle", { syntax });
	const content = await parser.parse(markdown, parseContext);
	return formatter.render(content.editTree, parseContext);
};

describe("a comment survives a round trip through markdown", () => {
	describe("in an XML catalog", () => {
		FORMS.forEach(({ name, xml }) => {
			test(name, async () => {
				expect(await roundTrip(xml, Syntax.xml)).toEqual(xml);
			});
		});
	});

	describe("in a Legacy catalog", () => {
		FORMS.filter((form) => form.legacy).forEach(({ name, legacy }) => {
			test(name, async () => {
				expect(await roundTrip(legacy, Syntax.legacy)).toEqual(legacy);
			});
		});
	});
});

describe("a comment written in another syntax is read and rewritten in the catalog's own", () => {
	FORMS.filter((form) => form.legacy).forEach(({ name, xml, legacy }) => {
		test(name, async () => {
			expect(await roundTrip(legacy, Syntax.xml)).toEqual(xml);
		});
	});

	LEGACY_FORMS.forEach(({ name, from, toXml }) => {
		test(name, async () => {
			expect(await roundTrip(from, Syntax.xml)).toEqual(toXml);
		});
	});
});

describe("the wrapper changes nothing about the block it wraps", () => {
	test("an openapi block is written the same way with and without a comment", async () => {
		const bare = await roundTrip(`<openapi src="./api.yaml"/>`, Syntax.xml);
		const commented = await roundTrip(`<comment id="1"><openapi src="./api.yaml"/></comment>`, Syntax.xml);
		expect(commented).toEqual(`<comment id="1">${bare}</comment>`);
	});
});

/**
 * Every diagram type is offered a comment by the block toolbar, and a diagram kept in a file is
 * written as a tag of its own. A tag the reader does not unwrap leaves an article that cannot be
 * parsed again, so saving it fails — this is how a comment on BPMN broke the save.
 */
describe("a comment on a diagram kept in a file survives the round trip", () => {
	Object.entries(DiagramType).forEach(([tag, diagramName]) => {
		test(diagramName, async () => {
			const diagram = `<${tag} path="./diagram.${tag}"/>`;
			const bare = await roundTrip(diagram, Syntax.xml);
			const commented = await roundTrip(`<comment id="1">${diagram}</comment>`, Syntax.xml);

			expect(bare.startsWith(`<${tag} `)).toBe(true);
			expect(commented).toEqual(`<comment id="1">${bare}</comment>`);
		});
	});
});

describe("a self-closing comment tag is neither read nor written", () => {
	test("it carries no comment into the editor", async () => {
		const content = await roundTrip(`<comment id="1"/>текст`, Syntax.xml);
		expect(content).not.toContain(`id="1"`);
	});
});

/**
 * The file keeping the wrapper is not enough: what the editor renders comes from the node in the
 * tree, and the outline is drawn only for a node whose `comment` attribute survived the parse.
 */
describe("a commented block reaches the editor as a node that carries the comment", () => {
	const parseTree = async (markdown: string) => {
		const { parser, parseContext } = await getParserTestData("emptyArticle", { syntax: Syntax.xml });
		return (await parser.parse(markdown, parseContext)).editTree;
	};

	type TreeNode = { type?: string; attrs?: { comment?: { id?: string } }; content?: TreeNode[] };

	const findNode = (tree: TreeNode, type: string): TreeNode => {
		if (!tree) return null;
		if (tree.type === type) return tree;
		for (const child of tree.content ?? []) {
			const found = findNode(child, type);
			if (found) return found;
		}
		return null;
	};

	test("an image opened from the file carries its comment id", async () => {
		const tree = await parseTree(`<comment id="1">![](./img.jpeg)</comment>`);

		expect(findNode(tree, "image")?.attrs?.comment?.id).toEqual("1");
	});

	test("an uncommented image carries no id", async () => {
		const tree = await parseTree(`![](./img.jpeg)`);

		expect(findNode(tree, "image")?.attrs?.comment?.id ?? null).toBeNull();
	});

	test("a code block opened from the file carries its comment id", async () => {
		const tree = await parseTree('<comment id="1">\n\n```ts\nconst a = 1;\n```\n\n</comment>');

		expect(findNode(tree, "code_block")?.attrs?.comment?.id).toEqual("1");
	});

	test("a diagram written in the article carries its comment id", async () => {
		const tree = await parseTree('<comment id="1">\n\n```mermaid\ngraph TD\n```\n\n</comment>');

		expect(findNode(tree, "diagrams")?.attrs?.comment?.id).toEqual("1");
	});

	test("a note in the container form carries its comment id, and its text stays text", async () => {
		const tree = await parseTree('<comment id="1">\n  <note type="info">\n    фываф\n  </note>\n</comment>');
		const note = findNode(tree, "note");

		expect(note?.attrs?.comment?.id).toEqual("1");
		expect(findNode(note, "paragraph")).not.toBeNull();
		expect(findNode(tree, "code_block")).toBeNull();
	});

	test("both comments of a nested pair reach their own blocks", async () => {
		const tree = await parseTree(
			'<comment id="1">\n  <note>\n    <comment id="2">\n      ```ts\n      код\n      ```\n    </comment>\n  </note>\n</comment>',
		);

		expect(findNode(tree, "note")?.attrs?.comment?.id).toEqual("1");
		expect(findNode(tree, "code_block")?.attrs?.comment?.id).toEqual("2");
	});

	test("a note opened from the file carries its comment id", async () => {
		const tree = await parseTree('<comment id="1">\n\n:::note\nтекст\n:::\n\n</comment>');

		expect(findNode(tree, "note")?.attrs?.comment?.id).toEqual("1");
	});
});

/**
 * The walk now reaches the text inside a container instead of writing the comment onto the
 * container itself (`takesCommentOnNode`). What matters in the file is the container's own syntax:
 * a wrapper serialized with a stray newline would break the table row or close the quote early.
 *
 * The table cell is the container that cannot carry a comment — `tableCell` is not in
 * `COMMENT_NODE_TYPES`. A quote cannot stand for that case: both `>` and `<blockquote>` parse into
 * a `note`, which can carry one, and the schema's `blockquote` node is reachable from no markdown
 * at all. The model-level branch is covered by BlockMark.unit instead.
 */
/**
 * The wrapper is a container, so wherever it stands it takes the indentation of the container around it
 * and adds a level of its own. Every level here is also a place the user can reach from the editor.
 */
describe("a commented block inside another block is a container at its own level", () => {
	const NESTED: { name: string; xml: string }[] = [
		{
			name: "a commented note inside a tab",
			xml: '<tabs>\n  <tab name="Первая">\n    <comment id="1">\n      <note>\n        текст\n      </note>\n    </comment>\n  </tab>\n</tabs>',
		},
		{
			name: "a commented code block inside a note",
			xml: '<note>\n  <comment id="1">\n    ```ts\n    код\n    ```\n  </comment>\n</note>',
		},
		{
			name: "a commented code block inside a list item",
			xml: '- пункт\n\n  <comment id="1">\n    ```ts\n    код\n    ```\n  </comment>',
		},
		{
			name: "a commented code block inside a table cell",
			xml: '<table header="row">\n  <tr>\n    <td>\n      <comment id="1">\n        ```ts\n        код\n        ```\n      </comment>\n    </td>\n  </tr>\n</table>',
		},
		{
			name: "a commented code block inside a commented note",
			xml: '<comment id="1">\n  <note>\n    <comment id="2">\n      ```ts\n      код\n      ```\n    </comment>\n  </note>\n</comment>',
		},
	];

	NESTED.forEach(({ name, xml }) => {
		test(name, async () => {
			expect(await roundTrip(xml, Syntax.xml)).toEqual(xml);
		});
	});

	test("a legacy catalog indents the wrapper's body the same way", async () => {
		const legacy = "[comment:1]\n  ```ts\n  код\n  ```\n[/comment]";
		expect(await roundTrip(legacy, Syntax.legacy)).toEqual(legacy);
	});
});

describe("a comment inside a container survives the round trip", () => {
	const QUOTE = '<note type="quote">\n  начало <comment id="1">фраза</comment> конец\n</note>';
	const TABLE = ["| Ячейка | Вторая |", "|---|---|", '| <comment id="1">текст</comment> | обычный |'].join("\n");

	test("a quote keeps its own shape and does not swallow the comment inside it", async () => {
		expect(await roundTrip(QUOTE, Syntax.xml)).toEqual(QUOTE);
	});

	test("a table row keeps its columns with a comment in a cell", async () => {
		expect(await roundTrip(TABLE, Syntax.xml)).toEqual(TABLE);
	});

	test("the legacy wrapper in a cell is rewritten in place, without breaking the row", async () => {
		const legacyCell = TABLE.replace('<comment id="1">текст</comment>', "[comment:1]текст[/comment]      ");

		expect(await roundTrip(legacyCell, Syntax.xml)).toEqual(TABLE);
	});
});
