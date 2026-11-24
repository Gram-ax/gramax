import type ServerContext from "../types/ServerContext";
import seo from "./seo";

const serverContextOf = (pathname: string) => {
	const fromNode = jest.fn().mockRejectedValue(new Error("Invalid token"));
	const serverContext = {
		path: { pathname },
		req: {},
		res: {},
		app: { contextFactory: { fromNode } },
	} as unknown as ServerContext;
	return { serverContext, fromNode };
};

describe("seo", () => {
	// The handler comes first in the chain: a token GES does not know must reach the route that answers 401 for it.
	test.each(["/api/catalogs", "/api/auth/login", "/health", "/catalog/article"])(
		"leaves %s alone without resolving the user",
		async (pathname) => {
			const { serverContext, fromNode } = serverContextOf(pathname);

			await expect(seo(serverContext)).resolves.toBeUndefined();
			expect(fromNode).not.toHaveBeenCalled();
		},
	);

	test.each(["/sitemap.xml", "/robots.txt", "/api/sitemap/catalog"])("resolves the user for %s", async (pathname) => {
		const { serverContext, fromNode } = serverContextOf(pathname);

		await expect(seo(serverContext)).rejects.toThrow("Invalid token");
		expect(fromNode).toHaveBeenCalledTimes(1);
	});
});
