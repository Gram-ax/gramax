import restorePending from "@ext/git/core/RestoreFromRevision/restorePending";

describe("Marks of returned articles", () => {
	beforeEach(() => localStorage.clear());

	it("remembers returned articles per catalog with the date of the change", () => {
		restorePending.mark("docs", ["a.md", "b.md"], "10/2/2026");
		expect(restorePending.get("docs")).toEqual({ "a.md": "10/2/2026", "b.md": "10/2/2026" });
		expect(restorePending.get("board")).toEqual({});
	});

	it("forgets the discarded articles and, after publishing, all of them", () => {
		restorePending.mark("docs", ["a.md", "b.md"], "10/2/2026");
		restorePending.clear("docs", ["a.md"]);
		expect(restorePending.get("docs")).toEqual({ "b.md": "10/2/2026" });
		restorePending.clear("docs");
		expect(restorePending.get("docs")).toEqual({});
	});

	it("forgets an article that is no longer changed, so a later edit is not called a return", () => {
		restorePending.mark("docs", ["a.md", "b.md"], "10/2/2026");
		restorePending.keepChanged("docs", new Set(["b.md", "c.md"]));
		expect(restorePending.get("docs")).toEqual({ "b.md": "10/2/2026" });
	});
});
