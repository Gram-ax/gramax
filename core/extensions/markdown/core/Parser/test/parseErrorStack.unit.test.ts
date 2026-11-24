import MarkdownParser from "@ext/markdown/core/Parser/Parser";

jest.mock("react", () => ({ ...jest.requireActual("react"), useLayoutEffect: jest.requireActual("react").useEffect }));

// The error dialog shows the stack of the error's cause, and only one level of cause crosses the API.
test("a parse that breaks in a token handler keeps the handler's stack for the error details", async () => {
	global.ResizeObserver = jest.fn().mockImplementation(() => ({
		observe: jest.fn(),
		unobserve: jest.fn(),
		disconnect: jest.fn(),
	}));
	// An image asks the parser context for its resources; a snippet parsed without one cannot answer.
	const failure = await new MarkdownParser().editParse("![](./image.png)\n", undefined).catch((error) => error);

	expect((failure.cause as Error).stack).toContain("imageToken");
});
