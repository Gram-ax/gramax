/** @jest-environment node */
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import ApplicationCache from "@app/cache/ApplicationCache";
import MountFileProvider from "@core/FileProvider/MountFileProvider/MountFileProvider";
import Path from "@core/FileProvider/Path/Path";
import type { Article } from "@core/FileStructue/Article/Article";
import JsFileStructureBackend from "@core/FileStructue/backend/JsFileStructureBackend";
import FileStructure from "@core/FileStructue/FileStructure";
import RouterPathProvider from "@core/RouterPath/RouterPathProvider";
import GitCommands from "@ext/git/core/GitCommands/GitCommands";
import type Repository from "@ext/git/core/Repository/Repository";
import ScopedCatalogs from "@ext/git/core/ScopedCatalogs/ScopedCatalogs";
import SourceType from "@ext/storage/logic/SourceDataProvider/model/SourceType";
import resolve from "./resolve";

jest.mock("@app/resolveModule/env", () => ({
	...jest.requireActual("@app/resolveModule/env"),
	isServerMode: () => false,
}));
jest.mock("@core/Api/middleware/CatalogReadMiddleware", () => ({
	CatalogReadMiddleware: jest.fn(() => ({ forCommand: jest.fn() })),
}));
jest.mock("@core/Api/middleware/MainMiddleware", () => ({
	MainMiddleware: jest.fn(() => ({ forCommand: jest.fn() })),
}));
jest.mock("@ext/security/logic/SecurityRules", () => ({ canReadCatalog: () => true }));

test("a broadcast opens V2 from a stale, dirty or newer checkout, preserving the working tree", async () => {
	const root = mkdtempSync(join(tmpdir(), "gramax-broadcast-reader-"));
	try {
		const origin = join(root, "origin");
		const local = join(root, "catalog");
		mkdirSync(origin);
		const git = (directory: string, ...args: string[]) =>
			execFileSync("git", args, { cwd: directory, stdio: "pipe" }).toString().trim();
		const publish = (body: string) => {
			writeFileSync(join(origin, "A.md"), body);
			git(origin, "add", ".");
			git(origin, "-c", "user.name=test", "-c", "user.email=test@test.com", "commit", "-qm", body);
			return git(origin, "rev-parse", "HEAD");
		};
		git(origin, "init", "-qb", "release/docs");
		writeFileSync(join(origin, ".doc-root.yaml"), "title: Procedures\n");
		publish("V1");
		git(root, "clone", "-q", origin, local);
		const published = publish("V2");
		const fp = MountFileProvider.fromDefault(new Path(root));
		const fs = new FileStructure(fp, false, [], new JsFileStructureBackend(fp, []));
		const catalog = await fs.getCatalogByPath(new Path("catalog"));
		const gitCommands = new GitCommands(fp.default(), catalog.basePath);
		const repo = {
			storage: {
				getType: async () => SourceType.gitLab,
				getGroup: async () => "team",
				getName: async () => "catalog",
				getSourceName: async () => "git.example.test",
			},
			gvc: {
				getCommitHash: gitCommands.getCommitHash.bind(gitCommands),
				getCurrentBranchName: async () => git(local, "branch", "--show-current"),
			},
		} as unknown as Repository;
		Object.assign(repo, { scopedCatalogs: new ScopedCatalogs(repo, new ApplicationCache()) });
		catalog.setRepository(repo, false);
		const workspace = { getCatalog: async () => catalog, getFileStructure: () => fs };
		Reflect.set(resolve, "_app", { wm: { current: () => workspace } });
		const fetch = jest.fn(async () => git(local, "fetch", "origin"));
		Reflect.set(resolve, "_commands", { storage: { fetchCmd: { do: fetch } } });

		const assertPinned = async () => {
			const before = readFileSync(join(local, "A.md"), "utf8");
			const head = git(local, "rev-parse", "HEAD");
			const target = await resolve.do({
				ctx: { user: {} } as never,
				resourceId: "team/catalog",
				path: "A.md",
				branch: "release/docs",
				published,
			});
			const version = await repo.scopedCatalogs.getScopedCatalog(catalog.basePath, fs, { commit: published });
			const selected = version.findItemByItemPath<Article>(version.getItemRefPath(new Path("A.md")));
			expect((await selected.getContent()).trim()).toBe("V2");
			expect(target.kind).toBe("article");
			if (target.kind !== "article") throw new Error("No link to the published article");
			const route = RouterPathProvider.parsePath(target.pathname);
			expect(route.catalogName).toBe(`catalog:commit-${published}`);
			expect(target.pathname).toBe(await version.getPathname(selected));
			expect(readFileSync(join(local, "A.md"), "utf8")).toBe(before);
			expect(git(local, "rev-parse", "HEAD")).toBe(head);
		};

		await assertPinned();
		expect(fetch).toHaveBeenCalledTimes(1);
		git(local, "merge", "--ff-only", published);
		writeFileSync(join(local, "A.md"), "Unpublished local edit");
		await assertPinned();
		git(local, "restore", "A.md");
		publish("V3");
		git(local, "pull", "--ff-only");
		await assertPinned();
		git(origin, "rm", "A.md");
		git(origin, "-c", "user.name=test", "-c", "user.email=test@test.com", "commit", "-qm", "Remove A");
		const missing = await resolve.do({
			ctx: { user: {} } as never,
			resourceId: "team/catalog",
			path: "A.md",
			branch: "release/docs",
			published,
		});
		expect(missing.kind).toBe("notFound");
		if (missing.kind !== "notFound") throw new Error("Expected the missing article route");
		expect(RouterPathProvider.parsePath(missing.pathname).catalogName).toBe(
			`catalog:commit-${git(origin, "rev-parse", "HEAD")}`,
		);
		expect(readFileSync(join(local, "A.md"), "utf8")).toBe("V3");
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});
