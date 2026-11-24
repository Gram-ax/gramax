import { MCP_PROMPT_MAP } from "../../prompts/mcpPromptMap";
import { FileConverter } from "./fileConverter";
import { MarkdownDocumentParser } from "./markdownParser";

type FakeTextItem = { str: string; hasEOL: boolean };

let mockPages: FakeTextItem[][] = [];
const mockDestroy = jest.fn(async () => {});

jest.mock("@app/resolveModule/frontend", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: () => async () => ({
		getDocument: () => ({
			promise: Promise.resolve({
				numPages: mockPages.length,
				getPage: async (pageNumber: number) => ({
					getTextContent: async () => ({ items: mockPages[pageNumber - 1] }),
				}),
				destroy: mockDestroy,
			}),
		}),
	}),
}));

const line = (str: string): FakeTextItem => ({ str, hasEOL: true });
const toText = () => FileConverter.toAgentText("report.pdf", new Uint8Array());

describe("FileConverter pdf", () => {
	beforeEach(() => {
		mockDestroy.mockClear();
	});

	test("marks every page with a service heading and keeps lines of the page", async () => {
		mockPages = [[line("Title"), { str: "second ", hasEOL: false }, line("line")], [line("Page two")]];

		expect(await toText()).toBe(
			[
				MCP_PROMPT_MAP.pdfPage.heading(1, 2),
				"",
				"Title\nsecond line",
				"",
				MCP_PROMPT_MAP.pdfPage.heading(2, 2),
				"",
				"Page two",
			].join("\n"),
		);
	});

	test("keeps a page without text layer and says so instead of dropping it", async () => {
		mockPages = [[line("Intro")], [{ str: "", hasEOL: false }], [line("Outro")]];

		const text = await toText();

		expect(text).toContain(`${MCP_PROMPT_MAP.pdfPage.heading(2, 3)}\n\n${MCP_PROMPT_MAP.pdfPage.noText}`);
		expect(text).toContain(`${MCP_PROMPT_MAP.pdfPage.heading(3, 3)}\n\nOutro`);
	});

	test("a page is readable by its heading id", async () => {
		mockPages = [[line("First")], [line("Second")], [line("Third")]];
		const text = await toText();
		const headings = MarkdownDocumentParser.getHeadingHierarchy(text);
		expect(headings).toHaveLength(3);

		expect(MarkdownDocumentParser.getHeadingSectionMarkdown(text, headings[1].id)).toBe(
			`${MCP_PROMPT_MAP.pdfPage.heading(2, 3)}\n\nSecond\n`,
		);
	});

	test("releases the document after reading its text", async () => {
		mockPages = [[line("Only")]];

		await toText();

		expect(mockDestroy).toHaveBeenCalledTimes(1);
	});

	test("counts the pages and releases the document", async () => {
		mockPages = [[line("One")], [line("Two")], [line("Three")]];

		expect(await FileConverter.countPdfPages(new Uint8Array())).toBe(3);
		expect(mockDestroy).toHaveBeenCalledTimes(1);
	});

	test("refuses to render a page out of range before rendering anything", async () => {
		mockPages = [[line("Only")]];

		await expect(FileConverter.renderPdfPages(new Uint8Array(), [1, 2])).rejects.toThrow(
			"page 2 is out of range: the document has 1 pages",
		);
		expect(mockDestroy).toHaveBeenCalledTimes(1);
	});

	test("says the page number is not an integer instead of calling it out of range", async () => {
		mockPages = [[line("One")], [line("Two")], [line("Three")]];

		await expect(FileConverter.renderPdfPages(new Uint8Array(), ["3" as unknown as number])).rejects.toThrow(
			'page must be an integer, got: "3"',
		);
		await expect(FileConverter.renderPdfPages(new Uint8Array(), [1.5])).rejects.toThrow(
			"page must be an integer, got: 1.5",
		);
	});
});
