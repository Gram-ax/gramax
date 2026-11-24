import * as env from "@app/resolveModule/env";
import { createEventEmitter } from "@core/Event/EventEmitter";
import Path from "@core/FileProvider/Path/Path";
import type FileStructure from "@core/FileStructue/FileStructure";
import type RepositoryProvider from "@ext/git/core/Repository/RepositoryProvider";
import ScopedCatalogsResolver from "@ext/git/core/ScopedCatalogs/events/ScopedCatalogsResolver";
import GitTreeFileProvider from "@ext/versioning/GitTreeFileProvider";
import { Workspace, type WorkspaceEvents } from "@ext/workspace/Workspace";

// getContextlessCatalog reads the workspace's private catalog entries; this is where they live.
const workspaceEntries = "_entries";

describe("a catalog named after a git reference", () => {
	test("resolves back to the same reference through getContextlessCatalog", async () => {
		const reference = "refs/remotes/origin/master";
		const ownerName = GitTreeFileProvider.scoped(new Path("tools"), { reference }).value;
		const scoped = { name: ownerName, load: async () => scoped };
		const getScopedCatalog = jest.fn(async () => scoped);
		const tools = {
			name: "tools",
			basePath: new Path("tools"),
			props: {},
			repo: { gvc: {}, scopedCatalogs: { getScopedCatalog } },
		};
		const fs = {} as FileStructure;
		const workspace = {
			events: createEventEmitter<WorkspaceEvents>(),
			getFileStructure: () => fs,
			[workspaceEntries]: new Map([["tools", { upgrade: async () => tools }]]),
		} as unknown as Workspace;

		const environment = jest.spyOn(env, "getExecutingEnvironment").mockReturnValue("tauri");
		new ScopedCatalogsResolver(workspace, {} as RepositoryProvider).mount();
		environment.mockRestore();

		const resolved = await Workspace.prototype.getContextlessCatalog.call(workspace, ownerName);

		expect(getScopedCatalog).toHaveBeenCalledWith(tools.basePath, fs, { reference });
		expect(resolved.name).toBe(ownerName);
	});
});
