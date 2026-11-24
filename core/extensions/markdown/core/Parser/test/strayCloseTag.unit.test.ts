import MarkdownParser from "@ext/markdown/core/Parser/Parser";

jest.mock("react", () => ({ ...jest.requireActual("react"), useLayoutEffect: jest.requireActual("react").useEffect }));
/** What a sync conflict leaves when the opening tag stayed on the other side of it. */
const withStrayClose = (close: string) => ["# Заголовок", "", "Текст", "", close, "", "Хвост", ""].join("\n");

describe("A closing tag whose opening tag is gone", () => {
	beforeAll(() => {
		global.ResizeObserver = jest.fn().mockImplementation(() => ({
			observe: jest.fn(),
			unobserve: jest.fn(),
			disconnect: jest.fn(),
		}));
	});

	test.each(["</note>", "{% /cut %}", ":::"])("%s does not stop the article from opening", async (close) => {
		const { editTree } = await new MarkdownParser().parse(withStrayClose(close));

		const text = JSON.stringify(editTree);
		expect(text).toContain("Текст");
		expect(text).toContain("Хвост");
	});

	test("a conflict that took the opening tag of a comment does not stop the article from opening", async () => {
		const content = [
			"Текст",
			"",
			"<<<<<<< Updated upstream",
			'<comment id="5x28N">',
			"",
			"Параграф",
			"=======",
			"Другой",
			">>>>>>> Stashed changes",
			"",
			"</comment>",
			"",
			"Хвост",
			"",
		].join("\n");

		const { editTree } = await new MarkdownParser().parse(content);

		const text = JSON.stringify(editTree);
		expect(text).toContain("Updated upstream");
		expect(text).toContain("Хвост");
	});
});
