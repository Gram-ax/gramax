import { type CatalogErrorGroupKey, CatalogErrorGroups } from "@core/FileStructue/Catalog/CatalogErrorGroups";
import { type HealthcheckResult, shownLevel } from "@ext/healthcheck/logic/errorCheckLevels";

/** `passed` — the rule found nothing; `running` — the check has not answered yet. */
export type RuleState = "error" | "warning" | "passed" | "running";

export interface RuleEntry {
	group: CatalogErrorGroupKey;
	state: RuleState;
	count: number;
}

const stateOrder: RuleState[] = ["error", "warning", "passed", "running"];

/**
 * The dialog's rules, the most important first. Until the check answers every rule is running; then a rule the
 * workspace turned off is not listed at all.
 */
export const listRules = (result: HealthcheckResult | null): RuleEntry[] => {
	const groups = Object.keys(CatalogErrorGroups) as CatalogErrorGroupKey[];
	if (!result) return groups.map((group) => ({ group, state: "running", count: 0 }));

	return groups
		.flatMap((group): RuleEntry[] => {
			const level = shownLevel(result.levels, group);
			if (!level) return [];
			const count = result.errors[group]?.length ?? 0;
			return [{ group, state: count ? level : "passed", count }];
		})
		.sort((a, b) => stateOrder.indexOf(a.state) - stateOrder.indexOf(b.state));
};
