import { latexToOmmlComponent } from "./latexToOmml";

jest.setTimeout(15000);

const CACHE_SIZE = 500;

describe("latexToOmmlComponent", () => {
	it("converts inline latex to OMML component", async () => {
		const result = await latexToOmmlComponent("E=mc^2", false);

		expect(result).not.toBeNull();
		expect(result.component).toHaveProperty("rootKey", "m:oMath");
	});

	it("caches results for the same input", async () => {
		const first = await latexToOmmlComponent("x^2", false);
		const second = await latexToOmmlComponent("x^2", false);

		expect(first).toBe(second);
	});

	it("keeps 500 formulas and evicts the oldest one", async () => {
		const formula = (i: number) => `a_{${i}}`;
		const first = await latexToOmmlComponent(formula(0));
		let last = first;
		for (let i = 1; i <= CACHE_SIZE; i++) last = await latexToOmmlComponent(formula(i));

		expect(await latexToOmmlComponent(formula(CACHE_SIZE))).toBe(last);
		expect(await latexToOmmlComponent(formula(0))).not.toBe(first);
	});

	it("keeps a formula used before eviction", async () => {
		const formula = (i: number) => `b_{${i}}`;
		const results = [];
		for (let i = 0; i < CACHE_SIZE; i++) results.push(await latexToOmmlComponent(formula(i)));

		await latexToOmmlComponent(formula(0));
		await latexToOmmlComponent(formula(CACHE_SIZE));

		expect(await latexToOmmlComponent(formula(0))).toBe(results[0]);
		expect(await latexToOmmlComponent(formula(1))).not.toBe(results[1]);
	});
});
