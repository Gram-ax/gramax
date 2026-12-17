import assignHeadingIds from "./assignHeadingIds";

const heading = (text: string, attrs?: Record<string, string>) => [
	{ type: "heading_open", tag: "h2", attrs },
	{ type: "inline", children: [{ type: "text", content: text }] },
	{ type: "heading_close", tag: "h2" },
];

const ids = (tokens: { type: string; attrs?: { id?: string }; meta?: { autoId?: string } }[]) =>
	tokens.filter((token) => token.type === "heading_open").map((token) => token.meta?.autoId ?? token.attrs?.id);

describe("assignHeadingIds", () => {
	test("gives identical headings distinct ids", () => {
		const tokens = [...heading("Section"), ...heading("Section"), ...heading("Section")];

		expect(ids(assignHeadingIds(tokens, new Set()))).toEqual(["section", "section-1", "section-2"]);
	});

	test("keeps a custom id and steps over it", () => {
		const tokens = [...heading("Custom", { id: "section" }), ...heading("Section")];

		expect(ids(assignHeadingIds(tokens, new Set()))).toEqual(["section", "section-1"]);
	});

	test("steps over the ids the article that includes this one has taken", () => {
		const takenByArticle = new Set(["setup"]);

		expect(ids(assignHeadingIds(heading("Setup"), takenByArticle))).toEqual(["setup-1"]);
	});
});
