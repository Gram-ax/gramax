import type Application from "@app/types/Application";
import { resolveRouteWorkspacePath } from "./loadRouteWorkspacePlugins";

jest.mock("@plugins/store", () => ({}));

const createApp = (currentPath: string) => {
	const wm = {
		getCatalogOrFindAtAnyWorkspace: jest.fn().mockResolvedValue(null),
		currentOrDefault: jest.fn().mockResolvedValue(undefined),
		maybeCurrent: () => ({ path: () => currentPath, config: async () => ({}) }),
	};
	return { app: { wm } as unknown as Application, wm };
};

describe("resolveRouteWorkspacePath", () => {
	it("ищет каталог по имени во всех воркспейсах для обычного пути", async () => {
		const { app, wm } = createApp("ws");

		await expect(resolveRouteWorkspacePath("/catalog/article", app)).resolves.toBe("ws");

		expect(wm.getCatalogOrFindAtAnyWorkspace).toHaveBeenCalledWith("catalog");
	});

	it("для ссылки на репозиторий ищет каталог только с проверкой источника", async () => {
		const { app, wm } = createApp("ges-ws");

		await expect(resolveRouteWorkspacePath("/ics%2Fint/accountv2/master/-/issue/article", app)).resolves.toBe(
			"ges-ws",
		);

		expect(wm.getCatalogOrFindAtAnyWorkspace).toHaveBeenCalled();
		for (const [, matches] of wm.getCatalogOrFindAtAnyWorkspace.mock.calls)
			expect(matches).toEqual(expect.any(Function));
	});
});
