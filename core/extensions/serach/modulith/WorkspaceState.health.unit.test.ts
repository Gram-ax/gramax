import { HealthcheckStatus } from "@ext/healthcheck/HealthChecker";
import { SearchHealthchecker } from "./SearchHealthchecker";
import { WorkspaceState } from "./WorkspaceState";

describe("WorkspaceState search health", () => {
	it("tracks indexing lifecycle and recovery per workspace", () => {
		const state = new WorkspaceState("workspace" as never, false);

		expect(state.getSearchHealth(["docs"])).toEqual({ phase: "no-data" });

		state.startCatalogHealthcheck("docs");
		expect(state.getSearchHealth(["docs"])).toMatchObject({ phase: "indexing" });

		state.markCatalogIndexingFailed("docs");
		expect(state.getSearchHealth(["docs"])).toEqual({ phase: "failed" });

		state.startCatalogHealthcheck("docs");
		state.markIndexedCatalog("docs");
		expect(state.getSearchHealth(["docs"])).toEqual({ phase: "ready" });
	});

	it("compares catalog names instead of catalog counts", () => {
		const state = new WorkspaceState("workspace" as never, false);
		state.startCatalogHealthcheck("old");
		state.markIndexedCatalog("old");

		expect(state.getSearchHealth(["new"])).toMatchObject({ phase: "indexing" });
	});

	it("reports indexing while an already indexed catalog is being reindexed", () => {
		const state = new WorkspaceState("workspace" as never, false);
		state.markIndexedCatalog("docs");
		state.startCatalogHealthcheck("docs");

		expect(state.getSearchHealth(["docs"])).toMatchObject({ phase: "indexing" });
	});

	it("does not report a stall while a long refresh of a built catalog keeps moving", async () => {
		const minute = 60_000;
		const now = jest.spyOn(Date, "now").mockReturnValue(0);
		const state = new WorkspaceState("workspace" as never, false);
		const firstBuild = state.progressManagers(true).progress;
		firstBuild.doneProgress(firstBuild.addProgress());
		state.markIndexedCatalog("docs");

		now.mockReturnValue(60 * minute);
		state.startCatalogHealthcheck("docs");
		const refresh = state.progressManagers(false).progress;
		const reportRefresh = refresh.getProgressCallback(refresh.addProgress());
		now.mockReturnValue(66 * minute);
		reportRefresh(0.5);
		now.mockReturnValue(67 * minute);
		const result = await new SearchHealthchecker(() => state.getSearchHealth(["docs"])).check();

		expect(result.status).toBe(HealthcheckStatus.DEGRADED);
		expect(result.code).toBeUndefined();
		expect(result.data).toMatchObject({ phase: "indexing", progress: 0.5 });
		now.mockRestore();
	});
});
