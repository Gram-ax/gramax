import FileStructure from "@core/FileStructue/FileStructure";
import { getSchema } from "@ext/markdown/core/edit/logic/Prosemirror/schema";
import type TokenTransformerFunc from "@ext/markdown/core/edit/logic/Prosemirror/TokenTransformerFunc";
import { Transformer } from "@ext/markdown/core/edit/logic/Prosemirror/transformer";
import type ParseError from "@ext/markdown/core/Parser/Error/ParseError";
import ParseErrorClass from "@ext/markdown/core/Parser/Error/ParseError";
import { isShowable, type ParsePosition } from "@ext/markdown/core/Parser/Error/ParsePosition";
import MdParser from "@ext/markdown/core/Parser/MdParser/MdParser";
import MarkdownParser, { asParseError } from "@ext/markdown/core/Parser/Parser";
import type { Token } from "@ext/markdown/core/render/logic/Markdoc";

jest.mock("react", () => ({ ...jest.requireActual("react"), useLayoutEffect: jest.requireActual("react").useEffect }));
jest.mock("next/router", () => ({ useRouter: jest.fn() }));

/** A table that lost its rows. (`<tr><td>` on one line reads fine since !3755 and no longer fails.) */
const CELLS_LOST = [
	"# Заголовок", //          1
	"", //                     2
	"Текст", //                3
	"", //                     4
	'<table header="row">', // 5
	"", //                     6
	"Ячейка", //               7  ← the mistake
	"", //                     8
	"</table>", //             9
	"",
].join("\n");

/** The same content given a row and a cell to live in. */
const CELLS_KEPT = CELLS_LOST.replace("Ячейка", "<tr>\n<td>\n\nЯчейка\n\n</td>\n</tr>");

const positionOfFailure = async (content: string): Promise<ParsePosition> => {
	try {
		await new MarkdownParser().parse(content);
	} catch (e) {
		return (e as ParseError).props?.position;
	}
	throw new Error("expected the parse to fail, it did not");
};

describe("A parse failure says where it happened", () => {
	beforeAll(() => {
		global.ResizeObserver = jest.fn().mockImplementation(() => ({
			observe: jest.fn(),
			unobserve: jest.fn(),
			disconnect: jest.fn(),
		}));
	});

	describe("the line is the content that does not fit, not the element that opened", () => {
		it("names the text that cannot be a row, not the <table> two lines above it", async () => {
			const position = await positionOfFailure(CELLS_LOST);

			expect(position.line).toBe(7);
			expect(CELLS_LOST.split("\n")[position.line - 1]).toBe("Ячейка");
		});

		it("shows that line: it is of the article, and the numbering can be trusted", async () => {
			expect(isShowable(await positionOfFailure(CELLS_LOST))).toBe(true);
		});
	});

	describe("the same content, given a row and a cell to live in, is not a failure at all", () => {
		it("parses", async () => {
			await expect(new MarkdownParser().parse(CELLS_KEPT)).resolves.toBeDefined();
		});
	});
});

describe("The line survives every rebuild of the tokens that carry it", () => {
	beforeAll(() => {
		global.ResizeObserver = jest.fn().mockImplementation(() => ({
			observe: jest.fn(),
			unobserve: jest.fn(),
			disconnect: jest.fn(),
		}));
	});

	describe("a table that fails as a whole is blamed on the table, not on the text before it", () => {
		// Table tags are rebuilt from scratch; without an inherited line the failure landed on the
		// paragraph above the table.
		const EMPTY_TABLE = ["первый", "", "второй", "", '<table header="row">', "</table>", ""].join("\n");

		it("names a line of the table", async () => {
			const position = await positionOfFailure(EMPTY_TABLE);

			expect(position.line).toBe(6);
			expect(EMPTY_TABLE.split("\n")[position.line - 1]).toBe("</table>");
		});

		it("does not name the paragraph above it", async () => {
			const position = await positionOfFailure(EMPTY_TABLE);

			expect(EMPTY_TABLE.split("\n")[position.line - 1]).not.toBe("второй");
		});
	});

	describe("a transformer that rebuilds a token inherits the line it replaced", () => {
		const transform = (tokenTransformer: TokenTransformerFunc, tokens: Token[]) =>
			new Transformer({}, [], [tokenTransformer], undefined, getSchema()).transformToken(tokens);

		it("stamps the source line on a token built without one", () => {
			const rebuild: TokenTransformerFunc = ({ token }) =>
				token.type === "custom" ? ({ type: "rebuilt" } as Token) : undefined;

			const result = transform(rebuild, [{ type: "custom", map: [41, 42] } as Token]);

			expect(result[0]).toMatchObject({ type: "rebuilt", map: [41, 42] });
		});

		it("leaves a line the transformer set itself alone", () => {
			const rebuild: TokenTransformerFunc = ({ token }) =>
				token.type === "custom" ? ({ type: "rebuilt", map: [7, 8] } as Token) : undefined;

			const result = transform(rebuild, [{ type: "custom", map: [41, 42] } as Token]);

			expect(result[0]).toMatchObject({ map: [7, 8] });
		});
	});
});

describe("A body line becomes a file line only with the body's own starting line", () => {
	// `parseMarkdown` trims the body, so the starting line has to be read from the file.
	const cases: [name: string, file: string, expected: number][] = [
		["frontmatter and one blank line", "---\ntitle: x\n---\n\nтело\n", 5],
		["frontmatter and three blank lines", "---\ntitle: x\n---\n\n\n\nтело\n", 7],
		["frontmatter and no blank line", "---\ntitle: x\n---\nтело\n", 4],
		["no frontmatter", "тело\n", 1],
		["no frontmatter, two leading blank lines", "\n\nтело\n", 3],
		// A BOM belongs to the file, not to its first line — `gray-matter` reads straight through one.
		["a byte-order mark before the frontmatter", "\uFEFF---\ntitle: x\n---\n\nтело\n", 5],
	];

	for (const [name, file, expected] of cases) {
		it(`starts the body on line ${expected} — ${name}`, () => {
			const { content, bodyStartLine } = new FileStructure(null, null).parseMarkdown(file);

			expect(bodyStartLine).toBe(expected);
			expect(file.split("\n")[bodyStartLine - 1]).toBe(content.split("\n")[0]);
		});
	}
});

describe("The schema says what did not fit, so nothing has to be described by hand", () => {
	beforeAll(() => {
		global.ResizeObserver = jest.fn().mockImplementation(() => ({
			observe: jest.fn(),
			unobserve: jest.fn(),
			disconnect: jest.fn(),
		}));
	});

	it("names the construct being built, so the complaint can be placed", async () => {
		const position = await positionOfFailure(CELLS_LOST);

		expect(position.mismatch).toMatchObject({ node: "table", got: "paragraph", expected: ["tableRow"] });
	});

	it("says where the construct opened, since the schema breaks below the tag that never closed", async () => {
		const position = await positionOfFailure(CELLS_LOST);

		// `<table header="row">` is the fifth line of the fixture, and `nodeLine` counts from zero.
		expect(position.mismatch.nodeLine).toBe(4);
	});

	it("names the node types as the schema names them, untranslated", async () => {
		const { mismatch } = await positionOfFailure(CELLS_LOST);

		expect([mismatch.got, ...mismatch.expected].every((name) => /^[a-zA-Z]+$/.test(name))).toBe(true);
	});
});

describe("A file with no body of its own is never given a line past its end", () => {
	// The scan runs off the end of such a file, and the number labels the editor's gutter.
	const cases: [name: string, file: string][] = [
		["an empty file", ""],
		["nothing but blank lines", "\n\n"],
		["frontmatter and nothing after it", "---\ntitle: x\n---\n"],
	];

	for (const [name, file] of cases) {
		it(`stays inside the file — ${name}`, () => {
			const { bodyStartLine } = new FileStructure(null, null).parseMarkdown(file);

			expect(bodyStartLine).toBeGreaterThanOrEqual(1);
			expect(bodyStartLine).toBeLessThanOrEqual(file.split("\n").length);
		});
	}
});

describe("A rewrite that moves lines is not undone by another that moves them back", () => {
	beforeAll(() => {
		global.ResizeObserver = jest.fn().mockImplementation(() => ({
			observe: jest.fn(),
			unobserve: jest.fn(),
			disconnect: jest.fn(),
		}));
	});

	// `preParse` grows the `<html>` block and drops the comment, so the document comes out the same
	// length while the table between them has moved.
	const COMPENSATED = [
		"<html>", //               1
		"<div>x</div>", //         2
		"</html>", //              3
		"", //                     4
		'<table header="row">', // 5
		"", //                     6
		"Ячейка", //               7  ← the mistake, and preParse will not leave it here
		"", //                     8
		"</table>", //             9
		"", //                    10
		"<!--", //                11
		"a", //                   12
		"b", //                   13
		"c", //                   14
		"-->", //                 15
	].join("\n");

	it("says nothing about the line rather than saying the wrong one", async () => {
		const position = await positionOfFailure(COMPENSATED);

		expect(position?.trustworthy).toBe(false);
		expect(isShowable(position)).toBe(false);
	});

	it("keeps the line count identical, which is what makes the end-to-end check unsafe", () => {
		const lines = (text: string) => text.split("\n").length;
		const parser = new MdParser({ tags: {} as never });
		const out = parser.preParse(COMPENSATED);

		expect(lines(out)).toBe(lines(COMPENSATED));
		expect(parser.linesPreserved).toBe(false);
	});
});

describe("A failure that already carries a position never lends it to another article", () => {
	// A line raised over another text is not this article's, and saying so is all that can be said.
	it("re-marks the position as counted elsewhere, and keeps the parser's own words", () => {
		const inner = new ParseErrorClass(new Error("Failed to create node table"), "чужой текст", {
			line: 6,
			origin: "article",
			trustworthy: true,
		});

		const outer = asParseError(inner, "текст этой статьи", true) as ParseError;

		expect(outer.props?.position?.origin).toBe("nested");
		expect(isShowable(outer.props?.position)).toBe(false);
		expect(outer.props?.reason).toBe("Failed to create node table");
	});

	it("leaves a failure that carries no position alone", () => {
		const outer = asParseError(new Error("что-то другое"), "текст этой статьи", true) as ParseError;

		expect(outer.props?.position).toBeUndefined();
		expect(outer.props?.reason).toBe("что-то другое");
	});
});
