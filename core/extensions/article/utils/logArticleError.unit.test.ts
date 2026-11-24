import logArticleError from "@ext/article/utils/logArticleError";
import { addEvent, Level } from "@ext/loggers/opentelemetry";
import MarkdownParser from "@ext/markdown/core/Parser/Parser";

jest.mock("react", () => ({ ...jest.requireActual("react"), useLayoutEffect: jest.requireActual("react").useEffect }));
jest.mock("next/router", () => ({ useRouter: jest.fn() }));
jest.mock("@ext/loggers/opentelemetry", () => ({
	...jest.requireActual("@ext/loggers/opentelemetry"),
	addEvent: jest.fn(),
}));

const addEventMock = addEvent as jest.Mock;

/** A table that lost its rows: the cell text on line 7 has no row to live in. */
const CELLS_LOST = ["# Заголовок", "", "Текст", "", '<table header="row">', "", "Ячейка", "", "</table>", ""].join(
	"\n",
);

const failureOf = async (content: string): Promise<unknown> => {
	try {
		await new MarkdownParser().parse(content);
	} catch (e) {
		return e;
	}
	throw new Error("expected the parse to fail, it did not");
};

describe("logArticleError", () => {
	beforeEach(() => addEventMock.mockReset());

	it("logs the parser's own words and the line, not the reader-facing text", async () => {
		const error = await failureOf(CELLS_LOST);

		logArticleError(error, "catalog/whats-new");

		expect(addEventMock).toHaveBeenCalledTimes(1);
		const [name, level, attrs] = addEventMock.mock.calls[0];
		expect(name).toBe("article-error");
		expect(level).toBe(Level.Commands);
		expect(attrs).toMatchObject({ path: "catalog/whats-new", type: "Parse", bodyLine: 7, lineOrigin: "article" });
		expect(attrs.reason).toBe((error as Error & { cause: Error }).cause.message);
		expect(attrs.reason).not.toBe((error as Error).message);
		expect(attrs.stack).toEqual(expect.any(String));
	});

	it("logs an error that is not a parse failure by its own message", () => {
		logArticleError(new TypeError("Cannot read properties of undefined"), "catalog/page");

		expect(addEventMock).toHaveBeenCalledWith(
			"article-error",
			Level.Commands,
			expect.objectContaining({
				path: "catalog/page",
				type: "TypeError",
				reason: "Cannot read properties of undefined",
			}),
		);
	});
});
