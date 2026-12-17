import type { AppConfig } from "@app/config/AppConfig";
import { buildIdentity, parseCacheWatchdog } from "./createModulithService";

const config = { buildVersion: "2026.10.23", isProduction: false } as AppConfig;

describe("The identity of a build", () => {
	const commit = process.env.CI_COMMIT_SHA;

	beforeEach(() => {
		delete process.env.CI_COMMIT_SHA;
	});

	afterAll(() => {
		if (commit) process.env.CI_COMMIT_SHA = commit;
	});

	test("is its version and commit wherever it was built from a commit, a stand of a merge request too", () => {
		process.env.CI_COMMIT_SHA = "0f2449085d";

		expect(buildIdentity(config)).toBe("2026.10.23 0f2449085d");
	});

	test("keeps the production cache recipe across releases with the same parser", () => {
		const first = buildIdentity({ ...config, isProduction: true });
		process.env.CI_COMMIT_SHA = "0f2449085d";

		expect(first).toBeDefined();
		expect(buildIdentity({ ...config, isProduction: true, buildVersion: "2026.11.9" })).toBe(first);
	});

	test("is none for a build from a working copy", () => {
		expect(buildIdentity(config)).toBeUndefined();
	});
});

describe("The parse cache watchdog", () => {
	afterEach(() => {
		delete process.env.GX_PARSE_CACHE_WATCHDOG;
	});

	test("checks one cached article in a hundred, one at least and ten at most", () => {
		expect(parseCacheWatchdog()).toEqual({ share: 0.01, min: 1, max: 10 });
	});

	test("checks every hit with GX_PARSE_CACHE_WATCHDOG set, or the share it names, unbounded", () => {
		const unbounded = { min: 0, max: Number.POSITIVE_INFINITY };
		for (const set of ["1", "true", "yes"]) {
			process.env.GX_PARSE_CACHE_WATCHDOG = set;
			expect(parseCacheWatchdog()).toEqual({ share: 1, ...unbounded });
		}
		process.env.GX_PARSE_CACHE_WATCHDOG = "0.25";
		expect(parseCacheWatchdog()).toEqual({ share: 0.25, ...unbounded });
		process.env.GX_PARSE_CACHE_WATCHDOG = "0";
		expect(parseCacheWatchdog()).toEqual({ share: 0, ...unbounded });
	});
});
