import charDiff from "@ext/git/core/Diff/logic/charDiff";

const render = (from: string, to: string) =>
	charDiff(from, to)
		.map((part) =>
			part.kind === "same" ? part.text : part.kind === "removed" ? `[-${part.text}]` : `{+${part.text}}`,
		)
		.join("");

describe("charDiff", () => {
	it("marks only the changed characters of an address", () => {
		expect(render("docs/logo-and-go-to-site", "docs/logo-and-to-site")).toBe("docs/logo-and-[-go-]to-site");
	});

	it("does not scatter a rewritten tail into letters", () => {
		expect(render("master/-/epic/available-catalogs", "master/-/uncategorized/done")).toBe(
			"master/-/[-epic/available-catalogs]{+uncategorized/done}",
		);
	});
});
