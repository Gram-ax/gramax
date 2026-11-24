import diagramErrorStack from "./diagramErrorStack";

const cause = (message: string, stack: string) => Object.assign(new Error(message), { stack });

const PARSE_ERROR = "Parse error on line 3:\n...  A->>B: hi    A->>: oops\n----------------------^";

describe("diagramErrorStack", () => {
	it("puts the message over a WebKit stack, which leaves it out", () => {
		const stack =
			"@tauri://localhost/assets/sequenceDiagram.js:1661:15174\nfromText@tauri://localhost/mermaid.js:2796:261";

		expect(diagramErrorStack(cause(PARSE_ERROR, stack))).toBe(`${PARSE_ERROR}\n\n${stack}`);
	});

	it("keeps a V8 stack that already starts with the message", () => {
		const stack = `Error: ${PARSE_ERROR}\n    at fromText (mermaid.js:2796:261)`;

		expect(diagramErrorStack(cause(PARSE_ERROR, stack))).toBe(stack);
	});

	it("shows a string cause as it came", () => {
		expect(diagramErrorStack("render failed: 500")).toBe("render failed: 500");
	});
});
