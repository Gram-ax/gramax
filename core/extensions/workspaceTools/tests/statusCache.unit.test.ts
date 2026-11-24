import { createEventEmitter } from "@core/Event/EventEmitter";
import Path from "@core/FileProvider/Path/Path";
import BaseCatalog from "@core/FileStructue/Catalog/BaseCatalog";
import YamlFileConfig from "@core/utils/YamlFileConfig";
import ArticleScopes from "@ext/articleProvider/logic/ArticleScopes";
import GitStorage from "@ext/git/core/GitStorage/GitStorage";
import type { GitStatus } from "@ext/git/core/GitWatcher/model/GitStatus";
import type { FsEventDto } from "@ext/Watchers/FsEvent";
import { handleBroadcastFsEvents } from "@ext/Watchers/FsEventsHandler";
import { FileStatus } from "@ext/Watchers/model/FileStatus";
import type { Workspace, WorkspaceEvents } from "@ext/workspace/Workspace";
import ToolsRuntime from "../logic/ToolsRuntime";
import { parseToolsRepository } from "../logic/toolsRepository";
import WorkspaceToolsHandler from "../logic/WorkspaceToolsHandler";

jest.mock("@app/resolveModule/env", () => ({
	...jest.requireActual("@app/resolveModule/env"),
	getExecutingEnvironment: () => "web",
}));

/** A repository that caches its status the way the working-copy one does. */
const repository = (changes: () => GitStatus[]) => {
	let cached: GitStatus[] | null = null;
	const repo = {
		computed: 0,
		gvc: {},
		isBare: false,
		events: createEventEmitter(),
		scopedCatalogs: { invalidateCache: jest.fn() },
		peekState: async () => ({ value: "default" }),
		status: async () => {
			if (!cached) {
				repo.computed++;
				cached = changes();
			}
			return cached;
		},
		resetCachedStatus: () => {
			cached = null;
		},
	};
	return repo;
};

const entry = (name: string, basePath: string, repo: ReturnType<typeof repository>) => ({
	name,
	basePath: new Path(basePath),
	props: {},
	behavior: {},
	repo,
	upgrade: () => null,
	toCatalogRelativePath: BaseCatalog.prototype.toCatalogRelativePath,
});

const modified = (relPath: string): FsEventDto => ({ relPath, kind: { type: "modified" } });

describe("The status the tools are read with", () => {
	let changed: GitStatus[];
	let tools: ReturnType<typeof repository>;
	let docs: ReturnType<typeof repository>;
	let runtime: ToolsRuntime;
	let workspace: Workspace;

	beforeEach(() => {
		jest.spyOn(GitStorage, "isInit").mockResolvedValue(true);
		changed = [];
		tools = repository(() => changed);
		docs = repository(() => []);
		const events = createEventEmitter<WorkspaceEvents>();
		const catalogs = new Map([
			["docs", entry("docs", "docs", docs)],
			["workspace-tools", entry("workspace-tools", ".workspace/tools", tools)],
		]);
		workspace = {
			events,
			getAllCatalogs: () => catalogs,
			goingCloneAt: () => null,
			getFileProvider: () => ({
				exists: async () => true,
				default: () => ({ rootPath: new Path("/status-cache") }),
			}),
			getFileStructure: () => ({ articleScopes: new ArticleScopes() }),
			yaml: () => YamlFileConfig.dummy(),
			path: () => "/status-cache",
		} as unknown as Workspace;

		new WorkspaceToolsHandler(workspace).mount();
		runtime = ToolsRuntime.find(workspace);
		runtime.repository = parseToolsRepository("gramax-test/workspace-tools");
	});

	test("is computed once, then served from the cache", async () => {
		expect(await runtime.reader.unpublished()).toBe(0);
		expect(await runtime.reader.unpublished()).toBe(0);
		expect(tools.computed).toBe(1);
	});

	test("is computed again after an fs event in the tools catalog, while another catalog is open", async () => {
		const signal = jest.spyOn(runtime.invalidator, "contentChanged");
		expect(await runtime.reader.unpublished()).toBe(0);

		changed = [{ path: new Path("fragments/req.md"), status: FileStatus.modified }];
		await handleBroadcastFsEvents(workspace, [modified(".workspace/tools/fragments/req.md")]);

		expect(await runtime.reader.unpublished()).toBe(1);
		expect(tools.computed).toBe(2);
		expect(signal).toHaveBeenCalledTimes(1);
	});

	test("is computed again, and the tools refreshed, when a whole group goes", async () => {
		const signal = jest.spyOn(runtime.invalidator, "contentChanged");

		await handleBroadcastFsEvents(workspace, [
			{ relPath: ".workspace/tools/templates", kind: { type: "removed" } },
		]);

		expect(signal).toHaveBeenCalledTimes(1);
	});

	test("stays cached after an edit in an ordinary catalog", async () => {
		const signal = jest.spyOn(runtime.invalidator, "contentChanged");
		expect(await runtime.reader.unpublished()).toBe(0);

		changed = [{ path: new Path("fragments/req.md"), status: FileStatus.modified }];
		await handleBroadcastFsEvents(workspace, [modified("docs/a.md")]);

		expect(await runtime.reader.unpublished()).toBe(0);
		expect(tools.computed).toBe(1);
		expect(signal).not.toHaveBeenCalled();
	});

	test("is computed again after a change outside the groups, which changes no tool", async () => {
		const signal = jest.spyOn(runtime.invalidator, "contentChanged");
		expect(await runtime.reader.unpublished()).toBe(0);

		changed = [{ path: new Path(".doc-root.yaml"), status: FileStatus.modified }];
		await handleBroadcastFsEvents(workspace, [modified(".workspace/tools/.doc-root.yaml")]);

		expect(await runtime.reader.unpublished()).toBe(1);
		expect(signal).not.toHaveBeenCalled();
	});
});
