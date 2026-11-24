import getViews from "./getViews";

const views = (count: number) =>
	Array.from({ length: count }, (_, index) => ({ id: `view-${index}`, name: `${index}` }));

const setup = (stored: number) => {
	const all = views(stored);
	const getViewsOnProvider = jest.fn(async (offset: number, limit: number) => all.slice(offset, offset + limit));
	const catalog = { customProviders: { viewProvider: { getViews: getViewsOnProvider } } };
	Reflect.set(getViews, "_app", {
		wm: { current: () => ({ getContextlessCatalog: jest.fn().mockResolvedValue(catalog) }) },
		conf: { isReadOnly: true },
	});
	return { getViewsOnProvider };
};

const call = (offset: number, limit: number) => getViews.do({ catalogName: "docs", offset, limit, ctx: {} as never });

describe("catalog/views/get", () => {
	it("returns one page and says more follow when the catalog has more views than the page", async () => {
		setup(12);

		const result = await call(0, 10);

		expect(result.views.map((view) => view.id)).toEqual(views(10).map((view) => view.id));
		expect(result.hasMore).toBe(true);
	});

	it("starts the next page right after the last view of the previous one", async () => {
		setup(12);

		const result = await call(10, 10);

		expect(result.views.map((view) => view.id)).toEqual(["view-10", "view-11"]);
		expect(result.hasMore).toBe(false);
	});

	it("says nothing more follows when the page holds exactly the rest", async () => {
		setup(10);

		const result = await call(0, 10);

		expect(result.views).toHaveLength(10);
		expect(result.hasMore).toBe(false);
	});
});
