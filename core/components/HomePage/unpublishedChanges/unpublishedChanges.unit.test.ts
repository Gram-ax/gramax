/**
 * @jest-environment node
 */
import type { CatalogLink } from "@ext/navigation/NavigationLinks";
import Style from "../Cards/model/Style";
import { hasUnpublishedCatalogChanges, selectUnpublishedCatalogLinks } from "./unpublishedChanges";

const catalogLink = (name: string, title = name): CatalogLink => ({
	name,
	title,
	pathname: `/${name}`,
	logo: "",
	style: Style.blue,
	group: "",
	order: 0,
	description: "",
	status: "ready",
});

const syncCount = (
	overrides: Partial<{ changed: number; push: number; pull: number; hasChanges: boolean; unlisted: boolean }> = {},
) => ({
	changed: 0,
	push: 0,
	pull: 0,
	hasChanges: false,
	...overrides,
});

describe("hasUnpublishedCatalogChanges", () => {
	test("treats local working changes as unpublished", () => {
		expect(hasUnpublishedCatalogChanges(syncCount({ changed: 2, hasChanges: true }))).toBe(true);
	});

	test("treats local commits waiting for push as unpublished", () => {
		expect(hasUnpublishedCatalogChanges(syncCount({ push: 1, hasChanges: true }))).toBe(true);
	});

	test("does not treat pull-only remote changes as unpublished", () => {
		expect(hasUnpublishedCatalogChanges(syncCount({ pull: 3, hasChanges: true }))).toBe(false);
	});

	test("does not treat empty or missing counts as unpublished", () => {
		expect(hasUnpublishedCatalogChanges(syncCount())).toBe(false);
		expect(hasUnpublishedCatalogChanges(undefined)).toBe(false);
	});

	test("does not include unlisted catalogs", () => {
		expect(hasUnpublishedCatalogChanges(syncCount({ changed: 1, unlisted: true, hasChanges: true }))).toBe(false);
		expect(hasUnpublishedCatalogChanges(syncCount({ push: 1, unlisted: true, hasChanges: true }))).toBe(false);
	});
});

describe("selectUnpublishedCatalogLinks", () => {
	const links = [catalogLink("alpha"), catalogLink("beta"), catalogLink("gamma"), catalogLink("delta")];

	test("selects changed and push catalogs in home-page order", () => {
		const result = selectUnpublishedCatalogLinks(links, {
			alpha: syncCount({ pull: 1, hasChanges: true }),
			beta: syncCount({ push: 1, hasChanges: true }),
			gamma: syncCount({ changed: 2, hasChanges: true }),
			delta: syncCount(),
		});

		expect(result.map((link) => link.name)).toEqual(["beta", "gamma"]);
	});

	test("skips catalogs without a matching link and unlisted catalogs", () => {
		const result = selectUnpublishedCatalogLinks(links, {
			alpha: syncCount({ changed: 1, unlisted: true, hasChanges: true }),
			missing: syncCount({ changed: 1, hasChanges: true }),
			gamma: syncCount({ changed: 1, hasChanges: true }),
		});

		expect(result.map((link) => link.name)).toEqual(["gamma"]);
	});
});
