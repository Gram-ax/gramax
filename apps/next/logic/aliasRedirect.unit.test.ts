import RouterPathProvider from "@core/RouterPath/RouterPathProvider";
import { getAliasRedirect } from "./aliasRedirect";

const aliased = { aliasedFrom: "docs/old", pathname: "docs/guide/install" };

describe("getAliasRedirect", () => {
	test("aliased article turns into a 302 to the canonical pathname", () => {
		expect(getAliasRedirect(aliased, { path: ["docs", "old"] })).toEqual({
			destination: "/docs/guide/install",
			statusCode: 302,
		});
	});

	test("route segments are dropped, the reader's search params carry over", () => {
		// Next merges the [[...path]] catch-all into query for both direct hits
		// and _next/data navigations — `path` must never leak into the redirect
		const query = { path: ["docs", "old"], from: "newsletter", tags: ["a", "b"] };
		expect(getAliasRedirect(aliased, query)?.destination).toBe("/docs/guide/install?from=newsletter&tags=a&tags=b");
	});

	test("docportal passes URLSearchParams: repeats survive, no `path` to drop", () => {
		const search = new URLSearchParams("from=newsletter&tags=a&tags=b");
		expect(getAliasRedirect(aliased, search)?.destination).toBe(
			"/docs/guide/install?from=newsletter&tags=a&tags=b",
		);
	});

	test("a read-only catalog's pathname already starts with a slash — no protocol-relative `//` redirect", () => {
		// The docportal serves read-only catalogs: `BaseCatalog.getPathname` returns
		// `getReadOnlyPathname(logicPath)`, i.e. "/docs/guide/install". A `//docs/...`
		// destination is a protocol-relative URL: the browser goes to host `docs`,
		// and the Next router throws "invariant: invalid relative URL".
		const pathname = RouterPathProvider.getReadOnlyPathname("docs/guide/install");
		expect(getAliasRedirect({ aliasedFrom: "docs/old", pathname }, { path: ["docs", "old"] })?.destination).toBe(
			"/docs/guide/install",
		);
	});

	test("no redirect for a plain article, a missing pathname, or an error article", () => {
		expect(getAliasRedirect({ pathname: "docs/plain" }, {})).toBeNull();
		expect(getAliasRedirect({ aliasedFrom: "docs/old" }, {})).toBeNull();
		expect(getAliasRedirect({ ...aliased, errorCode: 403 }, {})).toBeNull();
	});
});
