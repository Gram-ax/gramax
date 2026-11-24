import { getSdkUrl, getShimUrl } from "./EsModuleShimsLoader";

describe("plugin runtime URLs", () => {
	test("are served from the site root without a base path", () => {
		expect(getSdkUrl("")).toBe("/plugins/sdk.js");
		expect(getShimUrl("")).toBe("/plugins/es-module-shims.js");
	});

	test("are served under the base path", () => {
		expect(getSdkUrl("/docs")).toBe("/docs/plugins/sdk.js");
		expect(getShimUrl("/docs")).toBe("/docs/plugins/es-module-shims.js");
	});

	test("do not double the slash of a base path that ends with one", () => {
		expect(getSdkUrl("/docs/")).toBe("/docs/plugins/sdk.js");
		expect(getShimUrl("/docs/")).toBe("/docs/plugins/es-module-shims.js");
	});
});
