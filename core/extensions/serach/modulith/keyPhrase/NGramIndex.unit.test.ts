import { NGramIndex } from "./NGramIndex";

test("replaces an indexed item with a newer object for the same article", () => {
	const index = new NGramIndex<{ id: string; title: string }>();
	const original = { id: "docs/target", title: "Before" };
	const updated = { id: original.id, title: "After" };

	index.setTexts(original, ["search phrase"]);
	index.setTexts(updated, ["search phrase"]);

	expect(index.search("search phrase")).toEqual([updated]);

	index.removeById(updated.id);

	expect(index.search("search phrase")).toEqual([]);
});
