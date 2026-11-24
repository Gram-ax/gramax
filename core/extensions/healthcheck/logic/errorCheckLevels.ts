import {
	type CatalogErrorGroupKey,
	CatalogErrorGroups,
	type CatalogErrorLevel,
} from "@core/FileStructue/Catalog/CatalogErrorGroups";
import type { CatalogErrors } from "@ext/healthcheck/logic/Healthcheck";

export const errorCheckLevels = ["error", "warning", "ignore"] as const;

/** `error` blocks publishing, `warning` is only shown, `ignore` turns the rule off. */
export type ErrorCheckLevel = (typeof errorCheckLevels)[number];

/**
 * The workspace's `errorCheck` section — `title: error` — as GES keeps it in `error-check.yaml` and hands it to the
 * workspace. A rule it leaves out is a warning.
 */
export type ErrorCheckConfig = Partial<Record<CatalogErrorGroupKey, ErrorCheckLevel>>;

export type ErrorCheckLevels = Record<CatalogErrorGroupKey, ErrorCheckLevel>;

/**
 * The findings and the levels they were judged by, as the check read them from the workspace: the publish panel and
 * the dialog colour by these, so a level saved in GES shows on the next check, not on the next page load.
 */
export interface HealthcheckResult {
	errors: CatalogErrors;
	levels: ErrorCheckLevels;
}

export const DEFAULT_ERROR_CHECK_LEVEL: CatalogErrorLevel = "warning";

const isLevel = (value: unknown): value is ErrorCheckLevel => (errorCheckLevels as readonly unknown[]).includes(value);

/** The level of every rule: the configured one when it is a known level, a warning otherwise. */
export const resolveErrorCheckLevels = (config?: ErrorCheckConfig | null): ErrorCheckLevels =>
	Object.fromEntries(
		(Object.keys(CatalogErrorGroups) as CatalogErrorGroupKey[]).map((group) => {
			const level = config?.[group];
			return [group, isLevel(level) ? level : DEFAULT_ERROR_CHECK_LEVEL];
		}),
	) as ErrorCheckLevels;

/** The shown level of a rule; `null` for an ignored one, which is neither run nor shown. */
export const shownLevel = (levels: ErrorCheckLevels, group: CatalogErrorGroupKey): CatalogErrorLevel | null => {
	const level = levels[group];
	return level === "ignore" ? null : level;
};

/** An ignored rule finds nothing: neither the dialog, the publish panel nor the publish itself sees it. */
export const withoutIgnoredRules = (errors: CatalogErrors, levels: ErrorCheckLevels): CatalogErrors => {
	const result = { ...errors };
	for (const group of Object.keys(result) as CatalogErrorGroupKey[]) {
		if (levels[group] === "ignore") result[group] = [];
	}
	return result;
};

/** The requested file paths that an `error` rule found something in, each once, in the order found. */
export const findBlockingArticles = (errors: Partial<CatalogErrors>, levels: ErrorCheckLevels): string[] => {
	const blocking = new Set<string>();
	for (const [group, list] of Object.entries(errors) as [
		CatalogErrorGroupKey,
		CatalogErrors[CatalogErrorGroupKey],
	][]) {
		if (levels[group] !== "error") continue;
		for (const { args } of list ?? []) if (args?.filePath) blocking.add(args.filePath);
	}
	return [...blocking];
};
