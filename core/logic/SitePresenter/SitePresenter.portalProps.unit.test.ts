/**
 * @jest-environment node
 */
import SitePresenter from "./SitePresenter";

const portalPropsOf = (catalog: unknown, catalogs: Map<string, unknown>) => {
	const presenter = Object.create(SitePresenter.prototype) as SitePresenter;
	Reflect.set(presenter, "_workspace", { getAllCatalogs: () => catalogs });
	return Reflect.apply(Reflect.get(presenter, "_portalPropsOf"), presenter, [catalog]);
};

const base = { name: "docs", props: { portal: { download: false } } };
const catalogs = new Map([["docs", base]]);

describe("the portal switches that a catalog page carries", () => {
	test("a catalog carries its own", () => {
		expect(portalPropsOf(base, catalogs)).toEqual({ download: false });
	});

	test("a version page takes the switches of its base catalog, not those of its own tag", () => {
		const version = { name: "docs:v1.0", props: { resolvedVersion: { name: "v1.0" }, portal: undefined } };

		expect(portalPropsOf(version, catalogs)).toEqual({ download: false });
	});

	test("a version page of a base catalog that switched nothing off carries nothing, whatever its tag says", () => {
		const open = { name: "open", props: {} };
		const version = { name: "open:v1", props: { resolvedVersion: { name: "v1" }, portal: { download: false } } };

		expect(portalPropsOf(version, new Map([["open", open]]))).toBeUndefined();
	});
});
