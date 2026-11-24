import { searchWithSynonyms } from "./searchWithSynonyms";

const groups = [["эдо", "электронный документооборот"]];

describe("searchWithSynonyms", () => {
	const make = (answers: Record<string, string[]>) =>
		jest.fn(async (query: string) => (answers[query] ?? []).map((url) => ({ url })));

	it("searches once when the query has no word of the dictionary", async () => {
		const search = make({ перевод: ["/a"] });

		expect(await searchWithSynonyms("перевод", groups, search)).toEqual([{ url: "/a" }]);
		expect(search).toHaveBeenCalledTimes(1);
	});

	it("adds what the synonym finds after what the typed query finds, each result once", async () => {
		const search = make({ эдо: ["/a", "/b"], "электронный документооборот": ["/c", "/a"] });

		expect(await searchWithSynonyms("эдо", groups, search)).toEqual([{ url: "/a" }, { url: "/b" }, { url: "/c" }]);
	});

	it("finds by the synonym when the typed query finds nothing", async () => {
		const search = make({ "электронный документооборот": ["/c"] });

		expect(await searchWithSynonyms("эдо", groups, search)).toEqual([{ url: "/c" }]);
	});

	it("does not look for synonyms without a dictionary", async () => {
		const search = make({ эдо: ["/a"] });

		expect(await searchWithSynonyms("эдо", undefined, search)).toEqual([{ url: "/a" }]);
		expect(search).toHaveBeenCalledTimes(1);
	});
});
