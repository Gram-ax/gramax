import type Context from "@core/Context/Context";
import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import type { MaterialUsageRequest } from "@ext/serach/Searcher";
import getMaterialUsages from "./getMaterialUsages";

describe("elements/fragment/getMaterialUsages", () => {
	const baseRequest = (): MaterialUsageRequest => ({
		selectionReference: { kind: "fragment", id: "shared", lookedUpIn: "docs", scope: "workspace" },
		coverage: { type: "workspace" },
		workspacePath: "/ws",
	});

	test.each([
		null,
		{},
		{ kind: "fragment", owner: "tools" },
		{ kind: "fragment", owner: "tools", path: "" },
		{ kind: "fragment", owner: "", path: "tools/fragments/shared.md" },
		{ kind: "", owner: "tools", path: "tools/fragments/shared.md" },
		{ kind: "other", owner: "tools", path: "tools/fragments/shared.md" },
		{ kind: "fragment", owner: 123, path: "tools/fragments/shared.md" },
		{ kind: "fragment", owner: "tools", path: 123 },
	])("rejects malformed request.material %p with unavailable DefaultError", async (material) => {
		const getCatalog = jest.fn();
		const command = Object.assign(Object.create(getMaterialUsages) as typeof getMaterialUsages, {
			// biome-ignore lint/style/useNamingConvention: Command injection contract
			_app: {
				wm: { current: () => ({ path: () => "/ws", getCatalog }) },
				searcherManager: { getSearcher: jest.fn() },
			},
		});

		await expect(
			command.do({
				request: { ...baseRequest(), material: material as MaterialUsageRequest["material"] },
				ctx: {} as Context,
			}),
		).rejects.toBeInstanceOf(DefaultError);
		expect(getCatalog).not.toHaveBeenCalled();
	});
});
