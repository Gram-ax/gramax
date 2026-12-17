import UiLanguage from "@ext/localization/core/model/Language";
import t, { pluralFormOf } from "@ext/localization/locale/translate";

// Real keys, so a placeholder renamed in the locale but not at call sites fails here too.
describe("t placeholders", () => {
	test("fills a single placeholder", () => {
		expect(t("clone-branch-not-found-title", { branch: "release/2026.7" })).toBe("Branch release/2026.7 not found");
	});

	test("fills several placeholders in one string", () => {
		const text = t("catalog.error.already-exist-2", { storage: "gitlab", name: "doc-reader" });
		expect(text).toContain("gitlab");
		expect(text).toContain("doc-reader");
		expect(text).not.toContain("{{");
	});

	test("accepts hyphenated names — several strings use them", () => {
		expect(t("workspace.tooltip.has-changes.one", { count: 3 })).not.toContain("{{count}}");
	});

	test("coerces numbers, so call sites need no String()", () => {
		expect(t("agent.usage.tooltip-percent", { used: 40, left: 60 })).toContain("40");
	});

	test("leaves an unknown placeholder visible rather than blanking it", () => {
		expect(t("clone-branch-not-found-title", { nope: "x" })).toContain("{{branch}}");
	});

	test("returns the string untouched when no values are given", () => {
		expect(t("clone-branch-not-found-title")).toContain("{{branch}}");
	});

	test("second argument still forces a language", () => {
		expect(t("clone-branch-not-found-title", UiLanguage.en)).toBe("Branch {{branch}} not found");
	});

	// The global regex is shared: `replace` resets `lastIndex`, `test`/`exec` would not.
	test("repeated calls are unaffected by the shared pattern", () => {
		const first = t("clone-branch-not-found-title", { branch: "a" });
		const second = t("clone-branch-not-found-title", { branch: "b" });
		expect(first).toBe("Branch a not found");
		expect(second).toBe("Branch b not found");
	});
});

describe("pluralFormOf", () => {
	test("Russian counts by the last digits", () => {
		expect([1, 21, 501, 2, 34, 5, 11, 12, 111].map((count) => pluralFormOf(count, UiLanguage.ru))).toEqual([
			"one",
			"one",
			"one",
			"few",
			"few",
			"many",
			"many",
			"many",
			"many",
		]);
	});

	test("English has one for a single item only", () => {
		expect([1, 21, 501, 2, 0].map((count) => pluralFormOf(count, UiLanguage.en))).toEqual([
			"one",
			"many",
			"many",
			"many",
			"many",
		]);
	});
});
