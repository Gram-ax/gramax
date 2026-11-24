import type { ToolExecutionContext } from "../tool";
import { runGitCommit } from "./gitCommit";

const commit = () => {
	const catalog = {
		repo: {
			gvc: { add: jest.fn(), commit: jest.fn(), getChanges: jest.fn() },
			storage: { getSourceName: jest.fn(), updateSyncCount: jest.fn() },
		},
	};
	return runGitCommit({
		input: { catalogName: "docs", message: "Update", filePaths: ["docs/article.md"] },
		app: {
			wm: { current: () => ({ getContextlessCatalog: async () => catalog }) },
			rp: { getSourceData: jest.fn() },
		},
	} as unknown as ToolExecutionContext);
};

describe("runGitCommit", () => {
	test("reports the catalog as changed so the git index is refreshed", async () => {
		expect(await commit()).toMatchObject({ ok: true, navChanged: true });
	});
});
