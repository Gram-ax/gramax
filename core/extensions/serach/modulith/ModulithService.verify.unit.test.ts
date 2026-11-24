import { ModulithService } from "@ext/serach/modulith/ModulithService";

const verifiesHit = (cacheVerifyShare?: number): boolean =>
	// biome-ignore lint/style/useNamingConvention: the service's private field
	Reflect.get(ModulithService.prototype, "_verifiesHit").call({ _options: { cacheVerifyShare } });

describe("A pass of the search over the parse cache", () => {
	test("checks about one hit in a hundred at a share of 1 %", () => {
		let checked = 0;
		for (let i = 0; i < 100_000; i++) if (verifiesHit(0.01)) checked++;

		// One in a hundred of 100 000 is 1 000 give or take 32: far inside these bounds.
		expect(checked).toBeGreaterThan(800);
		expect(checked).toBeLessThan(1200);
	});

	test("checks every hit at 1, and none at 0 or with no share", () => {
		for (let i = 0; i < 1000; i++) {
			expect(verifiesHit(1)).toBe(true);
			expect(verifiesHit(0)).toBe(false);
			expect(verifiesHit()).toBe(false);
		}
	});
});
