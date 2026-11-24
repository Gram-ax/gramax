import {
	committedTrees,
	FIXTURES_WITH_MARKDOWN,
	parseFixtureTrees,
} from "@ext/git/core/Diff/logic/test/utils/generateDiffFixtures";
import Parser from "@ext/markdown/core/Parser/Parser";

// Unit tests diff the committed trees while e2e opens the markdown; a stale snapshot would let them test different documents.
describe("diff fixture trees match their markdown", () => {
	const parser = new Parser();

	it.each(FIXTURES_WITH_MARKDOWN)("%s", async (name) => {
		expect(await parseFixtureTrees(name, parser)).toEqual(committedTrees(name));
	});
});
