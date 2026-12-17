import { ModulithService } from "@ext/serach/modulith/ModulithService";

describe("The parse cache watchdog of a catalog's pass", () => {
	const limits = { min: 1, max: 10 };
	const ids = (count: number) => Array.from({ length: count }, (_, i) => `ws#docs/article-${i}`);
	/** Every article cached, as on a warm pass: the share picks among them. */
	const cache = { dependenciesOf: () => [] };

	const checkedOf = (
		articleIds: string[],
		share: number,
		cached: { dependenciesOf: (id: string) => unknown } = cache,
		bounds = limits,
	) => {
		const options = { parseCacheWatchdog: { share, ...bounds } };
		const watchdogChecks: (id: string) => boolean = Reflect.get(
			ModulithService.prototype,
			"_hitsWatchdogChecks",
		).call(
			// biome-ignore lint/style/useNamingConvention: the service's private fields
			{ _options: options },
			cached,
			articleIds,
		);
		return articleIds.filter(watchdogChecks).length;
	};

	test("checks one article of a catalog of 50, where one in a hundred rounds to none", () => {
		for (let i = 0; i < 100; i++) expect(checkedOf(ids(50), 0.01)).toBe(1);
	});

	test("checks ten articles of a catalog of 8 000, not eighty", () => {
		for (let i = 0; i < 20; i++) expect(checkedOf(ids(8000), 0.01)).toBe(10);
	});

	test("checks only articles that have an entry, and none in a catalog without any", () => {
		const articleIds = ids(30);
		const cachedOnly = new Set(articleIds.slice(0, 2));
		const someCached = { dependenciesOf: (id: string) => (cachedOnly.has(id) ? [] : undefined) };
		const nothingCached = { dependenciesOf: (): undefined => undefined };

		expect(checkedOf(articleIds, 0.01, someCached)).toBe(1);
		expect(checkedOf(articleIds, 0.01, nothingCached)).toBe(0);
	});

	test("checks no article at a share of 0", () => {
		expect(checkedOf(ids(8000), 0)).toBe(0);
	});

	test("checks every cached article at a share of 1 without limits, as GX_PARSE_CACHE_WATCHDOG=1 sets", () => {
		expect(checkedOf(ids(500), 1, cache, { min: 0, max: Number.POSITIVE_INFINITY })).toBe(500);
	});
});
