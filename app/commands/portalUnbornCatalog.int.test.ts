/** @jest-environment node */

import {
	addGitRemote,
	articleMd,
	callAsPortal,
	createSandbox,
	docRoot,
	PortalContext,
	PortalUser,
	resetServerApp,
	startServerApp,
} from "@app/test/serverAccess";
import Path from "@core/FileProvider/Path/Path";
import GitTreeReadError from "@ext/git/core/GitCommands/errors/GitTreeReadError";
import type GitSourceData from "@ext/git/core/model/GitSourceData.schema";
import BrokenRepository from "@ext/git/core/Repository/BrokenRepository";
import RepositoryProvider from "@ext/git/core/Repository/RepositoryProvider";
import SourceType from "@ext/storage/logic/SourceDataProvider/model/SourceType";
import { execFileSync } from "child_process";
import { existsSync, writeFileSync } from "fs";
import { join } from "path";

describe("unborn Git catalogs on DocPortal", () => {
	let sandbox: ReturnType<typeof createSandbox>;
	let server: Awaited<ReturnType<typeof startServerApp>>;
	const source: GitSourceData = {
		sourceType: SourceType.gitLab,
		domain: "gitlab.test",
		protocol: "https",
		token: "",
		userName: "reader",
		userEmail: "reader@test.com",
	};

	beforeEach(async () => {
		sandbox = createSandbox({
			"A/.doc-root.yaml": docRoot("Unpublished title"),
			"A/article.md": articleMd("Unpublished article", "unpublished body"),
		});
		addGitRemote(join(sandbox.root, "A"), "https://gitlab.test/group/A.git");
		server = await startServerApp(sandbox.root);
	});

	afterEach(async () => {
		resetServerApp();
		await RepositoryProvider.resetRepo();
		sandbox.dispose();
	});

	test("keeps catalog and source metadata available to the workspace admin", async () => {
		const { app, commands } = server;
		const workspace = app.wm.current();
		const entry = workspace.getAllCatalogs().get("A");
		expect(entry).toBeDefined();
		expect(entry.props.title).toBe("A");
		expect(entry.props.isGitRepo).toBe(true);
		expect(entry.repo).toBeInstanceOf(BrokenRepository);
		expect((entry.repo as BrokenRepository).error).toBeInstanceOf(GitTreeReadError);
		const admin = new PortalUser({ workspace: { [workspace.path()]: ["ConfigureWorkspace"] } });
		const ctx = new PortalContext({ user: admin });
		app.rp.setSourceData(ctx, source);
		const response = await callAsPortal(
			app,
			commands,
			commands.storage.getSourceDataUsage,
			admin,
			{ sourceName: "gitlab.test" },
			undefined,
			ctx,
		);
		expect(response.result).toEqual(["A"]);
	});

	test("refuses each catalog loading entry point before scanning unpublished files", async () => {
		const workspace = server.app.wm.current();
		const fs = workspace.getFileStructure();
		const scan = jest.spyOn(fs.backend, "scanCatalog");
		const entry = workspace.getAllCatalogs().get("A");
		expect(entry).toBeDefined();
		await expect(entry.upgrade("entry").load()).rejects.toThrow();
		await expect(fs.getCatalogByPath(new Path("A"))).rejects.toThrow();
		await expect(fs.getCatalogByPath(new Path("A"), false)).rejects.toThrow();
		const reread = await fs.getCatalogEntryByPath(new Path("A"));
		expect(reread.props.title).toBe("A");
		await expect(reread.load()).rejects.toThrow();
		expect(scan).not.toHaveBeenCalled();
	});

	test("recovers an unreadable catalog and loads its repaired Git tree", async () => {
		const { app, commands } = server;
		const workspace = app.wm.current();
		const admin = new PortalUser({
			workspace: { [workspace.path()]: ["ConfigureWorkspace", "ConfigureCatalog"] },
			catalogs: { A: ["ReadCatalogContent"] },
		});
		const ctx = new PortalContext({ user: admin });
		app.rp.setSourceData(ctx, source);
		const recover = jest.spyOn(app.rp, "recover").mockImplementation(async (repo, _subject, _data, onFinish) => {
			const cwd = join(sandbox.root, "A");
			writeFileSync(join(cwd, ".doc-root.yaml"), docRoot("Recovered title"));
			writeFileSync(join(cwd, "article.md"), articleMd("Recovered article", "published body"));
			execFileSync("git", ["add", "-A"], { cwd });
			execFileSync(
				"git",
				["-c", "user.name=Test", "-c", "user.email=test@example.com", "commit", "-qm", "Recover catalog"],
				{ cwd },
			);
			writeFileSync(join(cwd, ".doc-root.yaml"), docRoot("Unpublished title"));
			writeFileSync(join(cwd, "article.md"), articleMd("Unpublished article", "unpublished body"));
			await onFinish(repo.absolutePath, false);
			return { status: "done" };
		});
		const response = await callAsPortal(
			app,
			commands,
			commands.storage.startRecover,
			admin,
			{ catalogName: "A" },
			undefined,
			ctx,
		);
		expect(response.status).toBe(200);
		expect(response.result).toEqual({ started: true });
		await recover.mock.results[0].value;
		expect(recover).toHaveBeenCalledWith(
			expect.any(BrokenRepository),
			expect.any(String),
			expect.objectContaining({ name: "A", group: "group" }),
			expect.any(Function),
		);
		const loaded = await workspace.getContextlessCatalog("A");
		expect(loaded.props.title).toBe("Recovered title");
		expect(loaded.repo).not.toBeInstanceOf(BrokenRepository);
		expect(workspace.getFileProvider().at(new Path("A")).kind).toBe("git");
		expect(await workspace.getFileProvider().read(new Path("A/article.md"))).toBe(
			articleMd("Recovered article", "published body"),
		);
	});

	test("lets the workspace admin remove the unreadable catalog", async () => {
		const { app, commands } = server;
		const admin = new PortalUser({ workspace: { [app.wm.current().path()]: ["ConfigureWorkspace"] } });
		const response = await callAsPortal(app, commands, commands.catalog.remove, admin, { catalogName: "A" });
		expect(response.status).toBe(200);
		expect(existsSync(join(sandbox.root, "A"))).toBe(false);
		expect(app.wm.current().getAllCatalogs().has("A")).toBe(false);
	});
});
