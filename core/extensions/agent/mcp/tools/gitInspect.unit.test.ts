import Path from "@core/FileProvider/Path/Path";
import { FileStatus } from "@ext/Watchers/model/FileStatus";
import { runGitInspect } from "./gitInspect";

describe("git_inspect status", () => {
	it("reads statuses and line statistics in one repository operation", async () => {
		const getChanges = jest
			.fn()
			.mockResolvedValue([{ added: 4, deleted: 2, path: new Path("article.md"), status: FileStatus.modified }]);
		const diff = jest.fn(() => Promise.reject(new Error("must not issue separate diff calls")));
		const catalog = {
			basePath: new Path("catalog"),
			repo: { gvc: { diff, getChanges } },
		};
		const app = {
			wm: {
				current: () => ({
					getContextlessCatalog: async () => catalog,
					getFileProvider: () => ({}),
				}),
			},
		};

		const result = await runGitInspect({
			app,
			commands: {},
			ctx: {},
			input: { action: "status", catalogName: "catalog" },
		} as never);

		expect(getChanges).toHaveBeenCalledTimes(1);
		expect(getChanges).toHaveBeenCalledWith("workdir", true);
		expect(diff).not.toHaveBeenCalled();
		expect(result).toMatchObject({
			data: {
				catalogName: "catalog",
				changes: [
					{
						absolutePath: "catalog/article.md",
						added: 4,
						deleted: 2,
						path: "article.md",
						status: FileStatus.modified,
					},
				],
				totals: { added: 4, deleted: 2 },
			},
			ok: true,
		});
	});
});
