import { DIFF_COLLAPSE } from "@ext/git/core/Diff/logic/collapseThresholds";
import { buildDefaults } from "@ext/settings/components/useAppSettingsEditorForm";
import { AppSettings } from "@ext/settings/levels/app-settings";
import { createAppSettingsFormSchema } from "@ext/settings/logic/formSchema";
import { isClientOverridable } from "@ext/settings/logic/schemaUtils";

describe("contentCompare.collapseThreshold", () => {
	it("defaults to the built-in ratio and is client-overridable on hosted SSR", () => {
		expect(AppSettings.contentCompare.collapseThreshold.default).toBe(DIFF_COLLAPSE.ratio);
		expect(isClientOverridable(AppSettings, "contentCompare.collapseThreshold")).toBe(true);
	});

	it("accepts 0.1…1 and rejects 0 and 1.5", () => {
		const schema = createAppSettingsFormSchema().shape.contentCompare;
		const base = {
			sensitivity: "word",
			minSimilarity: 0.3,
			debounce: 300,
			minMatchLength: 3,
			stopWordMinBlocks: 16,
			cutDownMinWords: 4,
			cutDownMinKept: 0.8,
		};

		expect(schema.safeParse({ ...base, collapseThreshold: 0.1 }).success).toBe(true);
		expect(schema.safeParse({ ...base, collapseThreshold: 1 }).success).toBe(true);
		expect(schema.safeParse({ ...base, collapseThreshold: 0 }).success).toBe(false);
		expect(schema.safeParse({ ...base, collapseThreshold: 1.5 }).success).toBe(false);
	});

	it("keeps the four stored values and fills the newer settings from AppSettings", () => {
		const stored = {
			contentCompare: { sensitivity: "hybrid", minSimilarity: 0.6, debounce: 100, minMatchLength: 5 },
		};

		expect(buildDefaults(stored).contentCompare).toEqual({
			sensitivity: "hybrid",
			minSimilarity: 0.6,
			debounce: 100,
			minMatchLength: 5,
			stopWordMinBlocks: AppSettings.contentCompare.stopWordMinBlocks.default,
			cutDownMinWords: AppSettings.contentCompare.cutDownMinWords.default,
			cutDownMinKept: AppSettings.contentCompare.cutDownMinKept.default,
			collapseThreshold: DIFF_COLLAPSE.ratio,
		});
	});
});
