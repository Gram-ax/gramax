import { execSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { getConfig } from "@app/config/AppConfig";
import getApp from "@app/node/app";
import TestContext from "@app/test/TestContext";
import type Application from "@app/types/Application";
import RepositoryProvider from "@ext/git/core/Repository/RepositoryProvider";
import { TEST_GIT_FIXTURES_PATH } from "@ext/git/test/testGitFixturesPath";
import type { FsEventDto } from "@ext/Watchers/FsEvent";
import { handleFsEvents } from "@ext/Watchers/FsEventsHandler";
import type { WorkspaceConfig } from "@ext/workspace/WorkspaceConfig";
import ToolsRuntime from "../logic/ToolsRuntime";
import type { WorkspaceToolsState } from "../model/types";

/** The origin a clone of the fixture reports: GES serves the tools repository at this path. */
export const TOOLS_REPOSITORY = "tools-group/workspace-tools";
export const TOOLS_NAME = "workspace-tools";
const TOOLS_REMOTE_URL = `https://gitlab.test/${TOOLS_REPOSITORY}.git`;

export const md = (title: string, body = "", extra = "") => `---\ntitle: ${title}\n${extra}---\n\n${body}\n`;

export const SKELETON: Record<string, string> = {
	".doc-root.yaml": "title: Инструменты\n",
	"fragments/_index.md": md("Fragments", "", "order: 1\n"),
	"templates/_index.md": md("Templates", "", "order: 2\n"),
};

const AUTHOR = {
	GIT_AUTHOR_NAME: "test",
	GIT_AUTHOR_EMAIL: "test@test.com",
	GIT_COMMITTER_NAME: "test",
	GIT_COMMITTER_EMAIL: "test@test.com",
};

export const git = (cwd: string, args: string) =>
	execSync(`git ${args}`, { cwd, stdio: "pipe", env: { ...process.env, ...AUTHOR } })
		.toString()
		.trim();

export const enabled = (state: WorkspaceToolsState) => {
	if (!state.enabled) throw new Error("the workspace tools are off");
	return state;
};

/** `null` deletes the file. */
export const writeFiles = (root: string, files: Record<string, string | null>) => {
	for (const [path, content] of Object.entries(files)) {
		const full = join(root, path);
		if (content === null) {
			rmSync(full, { force: true });
			continue;
		}
		mkdirSync(dirname(full), { recursive: true });
		writeFileSync(full, content);
	}
};

/** The group of the served tools repositories: a tools path names a group and a repository. */
export const SERVED_GROUP = "gramax-test-tools";

/**
 * A repository git-http-mock-server serves at `http://localhost:8174/<name>.git`, and under any group as well: it
 * finds a repository by the last part of the path alone. Its tools path is `<SERVED_GROUP>/<name>`. The returned
 * function removes it.
 */
export const serveRepository = (name: string, files: Record<string, string>): (() => void) => {
	const work = mkdtempSync(join(tmpdir(), "gx-served-tools-"));
	const served = join(TEST_GIT_FIXTURES_PATH, `${name}.git`);
	rmSync(served, { recursive: true, force: true });
	git(work, "init -q -b master");
	writeFiles(work, files);
	git(work, "add -A");
	git(work, 'commit -q -m "tools"');
	git(TEST_GIT_FIXTURES_PATH, `clone -q --bare ${work} ${name}.git`);
	rmSync(work, { recursive: true, force: true });
	return () => rmSync(served, { recursive: true, force: true });
};

/** `none` leaves the tools folder for the application to clone into. */
type Clone = "workdir" | "bare" | "empty" | "none";

/**
 * A tools repository with an upstream to publish into, cloned into the workspace's tools folder and reporting
 * GES as its origin. An upstream change reaches the clone by `fetch`, as the application's own fetch would bring it.
 */
export default class ToolsFixture {
	readonly root = mkdtempSync(join(tmpdir(), "gx-workspace-tools-"));
	readonly upstream = join(this.root, "upstream");
	readonly workspace = join(this.root, "workspace");
	readonly tools = join(this.workspace, ".workspace/tools");
	app: Application;
	private readonly _gesUrl = process.env.GES_URL;

	constructor(
		upstreamFiles: Record<string, string>,
		workspaceFiles: Record<string, string>,
		private readonly _clone: Clone = "workdir",
	) {
		mkdirSync(this.upstream, { recursive: true });
		writeFiles(this.workspace, workspaceFiles);

		if (_clone === "none") return;
		if (_clone === "empty") {
			git(this.upstream, "init -q --bare -b master");
			git(this.workspace, `clone -q ${this.upstream} .workspace/tools`);
		} else {
			git(this.upstream, "init -q -b master");
			this.commit(upstreamFiles, "skeleton");
			git(this.workspace, `clone -q ${_clone === "bare" ? "--bare " : ""}${this.upstream} .workspace/tools`);
		}
		git(this.tools, `remote set-url origin ${TOOLS_REMOTE_URL}`);
	}

	/** `null` is a workspace without tools, as outside GES. */
	async start(
		toolsRepository: string | null = TOOLS_REPOSITORY,
		config: Partial<WorkspaceConfig> = {},
		mode: "portal" | "editor" = "portal",
	): Promise<Application> {
		delete global.app;
		delete global.commands;
		delete global.config;
		// CI exports GES_URL for its stand, whose config would replace the tools path each test sets.
		delete process.env.GES_URL;
		process.env.ROOT_PATH = this.workspace;
		this.app = await getApp(mode === "editor" ? { ...getConfig(), isReadOnly: false } : undefined);
		const yaml = this.app.wm.current().yaml();
		for (const [key, value] of Object.entries(config)) yaml.set(key as keyof WorkspaceConfig, value);
		yaml.set("toolsRepository", toolsRepository ?? undefined);
		await this.app.wm.setWorkspace(this.app.wm.current().path());
		return this.app;
	}

	get current() {
		return this.app.wm.current();
	}

	commit(files: Record<string, string | null>, message: string) {
		writeFiles(this.upstream, files);
		git(this.upstream, "add -A");
		git(this.upstream, `commit -q -m "${message}"`);
	}

	/** Brings the upstream into the clone; the returned repository has not heard of it yet. */
	async fetch() {
		const target = this._clone === "bare" ? "refs/heads/master" : "refs/remotes/origin/master";
		git(this.tools, `fetch -q ${this.upstream} +refs/heads/master:${target}`);
		await RepositoryProvider.resetRepo();
	}

	/** Changes the working tree behind the application's back, then tells it the way a watcher does. */
	async edit(files: Record<string, string | null>, openCatalog = "docs") {
		const events: FsEventDto[] = Object.entries(files).map(([path, content]) => ({
			relPath: `.workspace/tools/${path}`,
			kind: { type: content === null ? "removed" : existsSync(join(this.tools, path)) ? "modified" : "created" },
		}));
		writeFiles(this.tools, files);
		await this.notify(events, openCatalog);
	}

	/** Waits for the parses that took content from the tools to be marked stale. */
	async notify(events: FsEventDto[], openCatalog = "docs") {
		await handleFsEvents({
			ctx: new TestContext(),
			catalogName: openCatalog,
			events,
			workspace: this.current,
			sitePresenterFactory: this.app.sitePresenterFactory,
		});
		await this.settle();
	}

	async settle() {
		await ToolsRuntime.find(this.current).invalidator.settle();
	}

	async discardLocalChanges() {
		git(this.tools, "checkout -q -- .");
		git(this.tools, "clean -fdq");
		await this.notify([{ relPath: "", kind: { type: "rescan" } }]);
	}

	async dispose() {
		await RepositoryProvider.resetRepo();
		delete global.app;
		delete global.commands;
		delete global.config;
		if (this._gesUrl !== undefined) process.env.GES_URL = this._gesUrl;
		rmSync(this.root, { recursive: true, force: true });
	}
}
