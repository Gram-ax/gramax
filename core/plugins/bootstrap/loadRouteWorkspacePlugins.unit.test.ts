import { getExecutingEnvironment } from "@app/resolveModule/env";
import type Application from "@app/types/Application";
import { resolveRouteWorkspacePath } from "./loadRouteWorkspacePlugins";

jest.mock("@plugins/store", () => ({}));
jest.mock("@app/resolveModule/env", () => ({
	...jest.requireActual("@app/resolveModule/env"),
	getExecutingEnvironment: jest.fn(() => "tauri"),
}));

const createApp = (currentPath: string) => {
	const wm = {
		getCatalogOrFindAtAnyWorkspace: jest.fn().mockResolvedValue(null),
		currentOrDefault: jest.fn().mockResolvedValue(undefined),
		hasWorkspace: jest.fn().mockReturnValue(true),
		maybeCurrent: jest.fn(() => ({
			path: () => currentPath,
			config: async () => ({}),
		})),
	};
	return { app: { wm } as unknown as Application, wm };
};

describe("resolveRouteWorkspacePath", () => {
	beforeEach(() => {
		jest.mocked(getExecutingEnvironment).mockReturnValue("tauri");
	});

	it("не создаёт пространство при открытии главной страницы Tauri", async () => {
		const { app, wm } = createApp("/default");
		wm.hasWorkspace.mockReturnValue(false);
		wm.maybeCurrent.mockReturnValue(null);

		await expect(resolveRouteWorkspacePath("/", app)).resolves.toBeUndefined();

		expect(wm.currentOrDefault).not.toHaveBeenCalled();
	});
	it("продолжает выбирать существующее пространство в Tauri", async () => {
		const { app, wm } = createApp("/default");
		await expect(resolveRouteWorkspacePath("/", app)).resolves.toBe("/default");
		expect(wm.currentOrDefault).toHaveBeenCalledTimes(1);
	});
	it("создаёт пространство по умолчанию вне Tauri, если активного нет", async () => {
		jest.mocked(getExecutingEnvironment).mockReturnValue("web");
		const { app, wm } = createApp("/default");
		wm.hasWorkspace.mockReturnValue(false);
		const workspace = wm.maybeCurrent();
		wm.maybeCurrent.mockReturnValue(null);
		wm.currentOrDefault.mockImplementation(async () => {
			wm.maybeCurrent.mockReturnValue(workspace);
		});

		await expect(resolveRouteWorkspacePath("/", app)).resolves.toBe("/default");

		expect(wm.currentOrDefault).toHaveBeenCalledTimes(1);
	});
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
