import { CatalogErrorGroups } from "@core/FileStructue/Catalog/CatalogErrorGroups";
import { resolveErrorCheckLevels } from "@ext/healthcheck/logic/errorCheckLevels";
import type { CatalogError, CatalogErrors } from "@ext/healthcheck/logic/Healthcheck";
import { listRules } from "@ext/healthcheck/logic/ruleList";

const finding = { code: "", message: "" } as CatalogError;

const result = (errors: Partial<CatalogErrors>, config = {}) => ({
	errors: errors as CatalogErrors,
	levels: resolveErrorCheckLevels(config),
});

describe("listRules", () => {
	test("every rule is running until the check answers", () => {
		const rules = listRules(null);

		expect(rules).toHaveLength(Object.keys(CatalogErrorGroups).length);
		expect(rules.every((rule) => rule.state === "running")).toBe(true);
	});

	test("errors come first, then warnings, then the rules that found nothing", () => {
		const rules = listRules(
			result({ links: [finding], images: [finding, finding], title: [finding] }, { title: "error" }),
		);

		expect(rules.slice(0, 3)).toEqual([
			{ group: "title", state: "error", count: 1 },
			{ group: "links", state: "warning", count: 1 },
			{ group: "images", state: "warning", count: 2 },
		]);
		expect(rules.slice(3).every((rule) => rule.state === "passed")).toBe(true);
	});

	test("a rule the workspace turned off is not listed", () => {
		const rules = listRules(result({ aliases: [finding] }, { aliases: "ignore" }));

		expect(rules.map((rule) => rule.group)).not.toContain("aliases");
		expect(rules).toHaveLength(Object.keys(CatalogErrorGroups).length - 1);
	});
});
