import { basePortalProps } from "./basePortalProps";

const catalogs = new Map([
	["docs", { props: { portal: { download: false as const } } }],
	["plain", { props: {} }],
]);

describe("basePortalProps", () => {
	test.each(["docs", "docs:v1.0", "docs~v1.0"])("takes the portal switches of the base catalog for %s", (name) => {
		expect(basePortalProps(catalogs, name)).toEqual({ download: false });
	});

	test("is absent for a catalog without the group and for an unknown catalog", () => {
		expect(basePortalProps(catalogs, "plain:v1")).toBeUndefined();
		expect(basePortalProps(catalogs, "missing")).toBeUndefined();
	});
});
