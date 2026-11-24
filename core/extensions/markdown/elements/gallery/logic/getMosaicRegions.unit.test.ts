import getMosaicRegions from "@ext/markdown/elements/gallery/logic/getMosaicRegions";
import layoutMosaic from "@ext/markdown/elements/gallery/logic/layoutMosaic";

const regionsOf = (ratios: number[]) => getMosaicRegions(layoutMosaic(ratios, { width: 1000, spacing: 4 }).items);

describe("getMosaicRegions", () => {
	test("returns a single item as is", () => {
		expect(regionsOf([1])).toEqual({ kind: "item", index: 0 });
	});

	test("splits side by side items into columns", () => {
		const region = regionsOf([1, 1]);

		expect(region.kind).toBe("columns");
		expect(region.kind === "columns" && region.children).toEqual([
			{ kind: "item", index: 0 },
			{ kind: "item", index: 1 },
		]);
	});

	test("splits a narrow left item and a stacked right column", () => {
		const region = regionsOf([9 / 16, 1, 1]);

		expect(region).toMatchObject({
			kind: "columns",
			children: [
				{ kind: "item", index: 0 },
				{
					kind: "rows",
					children: [
						{ kind: "item", index: 1 },
						{ kind: "item", index: 2 },
					],
				},
			],
		});
	});

	test("splits a wide top item and a row below", () => {
		const region = regionsOf([16 / 9, 1, 1]);

		expect(region).toMatchObject({
			kind: "rows",
			children: [{ kind: "item", index: 0 }, { kind: "columns" }],
		});
	});

	test("gives columns their share of the width", () => {
		const region = regionsOf([1, 1]);

		expect(region.kind === "columns" && region.shares.reduce((sum, share) => sum + share, 0)).toBeCloseTo(1);
	});

	test("keeps every item exactly once for large galleries", () => {
		const collect = (region: ReturnType<typeof regionsOf>): number[] =>
			region.kind === "item" ? [region.index] : region.children.flatMap(collect);

		expect(collect(regionsOf([1.5, 1, 0.7, 1.2, 1, 0.8, 1.9, 1, 1, 0.6])).sort((a, b) => a - b)).toEqual([
			0, 1, 2, 3, 4, 5, 6, 7, 8, 9,
		]);
	});
});
