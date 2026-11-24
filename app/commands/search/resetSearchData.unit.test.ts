import resetSearchData from "./resetSearchData";

const reindexWith = (versions: number[]) => {
	let calls = 0;
	const searcher = {
		updateIndex: jest.fn(async () => {}),
		indexVersion: async () => versions[calls++],
	};
	Reflect.set(resetSearchData, "_app", { searcherManager: { getSearcher: () => searcher } });
	return searcher;
};

describe("Reindex on request", () => {
	test("reports a change when the index version grew", async () => {
		const searcher = reindexWith([4, 5]);

		expect(await resetSearchData.do({ catalogName: "docs" })).toEqual({ changed: true, version: 5 });
		expect(searcher.updateIndex).toHaveBeenCalledWith({ force: undefined, catalogName: "docs" });
	});

	test("reports no change when the index stayed as it was", async () => {
		reindexWith([4, 4]);

		expect(await resetSearchData.do({ catalogName: "docs" })).toEqual({ changed: false, version: 4 });
	});
});
