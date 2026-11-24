import type { AppConfig } from "@app/config/AppConfig";
import { buildIdentity, cacheVerifyShare } from "./createModulithService";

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

	test("is its version for a production image the commit does not reach", () => {
		expect(buildIdentity({ ...config, isProduction: true })).toBe("2026.10.23");
	});

	test("is none for a build from a working copy", () => {
		expect(buildIdentity(config)).toBeUndefined();
	});
});

describe("The share of cache hits checked against a fresh parse", () => {
	afterEach(() => {
		delete process.env.GX_CACHE_VERIFY;
	});

	test("is one in a hundred on a portal", () => {
		expect(cacheVerifyShare()).toBe(0.01);
	});

	test("is every hit with GX_CACHE_VERIFY set", () => {
		for (const verify of ["1", "true", "yes"]) {
			process.env.GX_CACHE_VERIFY = verify;
			expect(cacheVerifyShare()).toBe(1);
		}
	});

	test("is the share GX_CACHE_VERIFY names, none at 0", () => {
		process.env.GX_CACHE_VERIFY = "0.25";
		expect(cacheVerifyShare()).toBe(0.25);
		process.env.GX_CACHE_VERIFY = "0";
		expect(cacheVerifyShare()).toBe(0);
	});
});
