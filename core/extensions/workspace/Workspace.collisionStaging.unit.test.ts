import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import ApplicationCache from "@app/cache/ApplicationCache";
import { createEventEmitter } from "@core/Event/EventEmitter";
import MountFileProvider from "@core/FileProvider/MountFileProvider/MountFileProvider";
import Path from "@core/FileProvider/Path/Path";
import type { Catalog } from "@core/FileStructue/Catalog/Catalog";
import FileStructure from "@core/FileStructue/FileStructure";
import type GitVersionControl from "@ext/git/core/GitVersionControl/GitVersionControl";
import type { GitVersionControlEvents } from "@ext/git/core/GitVersionControl/GitVersionControl";
import WorkdirRepository from "@ext/git/core/Repository/WorkdirRepository";
import { Workspace } from "@ext/workspace/Workspace";

describe("Workspace FP staging during catalog hydration and collision healing", () => {
	let root: string;
	let fp: MountFileProvider;
	let repos: WorkdirRepository[];

	beforeEach(() => {
		root = mkdtempSync(join(tmpdir(), "gx-ws-collision-staging-"));
		fp = MountFileProvider.fromDefault(new Path(root));
		repos = [];
	});

	afterEach(() => {
		for (const repo of repos) repo.unsubscribeEvents();
		rmSync(root, { recursive: true, force: true });
	});

	const seedCollisionCatalog = async (name: string) => {
		await fp.write(new Path(`${name}/.doc-root.yaml`), `title: ${name}\n`);
		await fp.write(new Path(`${name}/foo.md`), "# Foo\n\nbody A\n");
		await fp.write(new Path(`${name}/foo/_index.md`), "# Foo Category\n\nbody B\n");
		await fp.write(new Path(`${name}/other.md`), "# Other\n\n[link](foo.md)\n");
	};

	const makeRepo = (basePath: Path) => {
		const add = jest.fn().mockResolvedValue(undefined);
		const gvc = {
			add,
			events: createEventEmitter<GitVersionControlEvents>(),
			resetCachedStatus: jest.fn(),
		} as unknown as GitVersionControl;
		const repo = new WorkdirRepository(basePath, fp, gvc, null, new ApplicationCache(), true);
		repos.push(repo);
		return { repo, add };
	};

	const makeWorkspaceWithCollisionRepoint = () => {
		const fs = new FileStructure(fp, false);
		fs.events.on("catalog-collision-healed", async ({ catalog, movements }) => {
			for (const movement of movements) {
				const otherPath = catalog.basePath.join(new Path("other.md"));
				if (!(await fp.exists(otherPath))) continue;
				const content = await fp.read(otherPath);
				await fp.write(
					otherPath,
					content.replace(movement.oldPath.nameWithExtension, movement.newPath.nameWithExtension),
				);
			}
		});
		const created = new Map<string, { repo: WorkdirRepository; add: jest.Mock }>();
		const rp = {
			getRepositoryByPath: jest.fn(async (path: Path) => {
				const built = makeRepo(path);
				created.set(path.value, built);
				return built.repo;
			}),
			tryInitEntryCloningStatus: jest.fn(),
		};
		const WorkspaceClass = Workspace as unknown as new (...args: unknown[]) => Workspace;
		const workspace = new WorkspaceClass(root, null, fs, rp, null);
		return { workspace, fs, rp, created };
	};

	const stagedPaths = (add: jest.Mock): string[] =>
		add.mock.calls.flatMap(([paths]: [Path[]]) => paths.map((p) => p.value));

	test("CatalogEntry load subscribes FP events before hydration, flushes healed and repointed files, and opens a fresh repo on addCatalog", async () => {
		await seedCollisionCatalog("col");
		const { workspace, fs, rp, created } = makeWorkspaceWithCollisionRepoint();
		const entry = await fs.getCatalogEntryByPath(new Path("col"));

		await Reflect.get(workspace, "_initEntry").call(workspace, entry, fp);
		const initialAdd = created.get("col").add;
		expect(rp.getRepositoryByPath).toHaveBeenCalledTimes(1);

		const catalog = await workspace.getContextlessCatalog("col");

		expect(rp.getRepositoryByPath).toHaveBeenCalledTimes(2);
		expect(catalog.repo).toBe(created.get("col").repo);
		expect(stagedPaths(initialAdd)).toEqual(expect.arrayContaining(["foo.md", "foo-2.md", "other.md"]));
	});

	test("loadCatalogByPath subscribes FP events before hydration, runs beforeAdd, and reuses the repo", async () => {
		await seedCollisionCatalog("cloned");
		const { workspace, rp, created } = makeWorkspaceWithCollisionRepoint();
		const seenProps: string[] = [];

		const catalog = await workspace.loadCatalogByPath(new Path("cloned"), (loaded) => {
			seenProps.push(loaded.name);
			delete loaded.props.isCloning;
		});
		await catalog.repo.flushGitStaging();

		const { repo, add } = created.get("cloned");
		expect(seenProps).toEqual(["cloned"]);
		expect(catalog.repo).toBe(repo);
		expect(rp.getRepositoryByPath).toHaveBeenCalledTimes(1);
		expect(stagedPaths(add)).toEqual(expect.arrayContaining(["foo.md", "foo-2.md", "other.md"]));
	});

	test("loadCatalogByPath unsubscribes FP events if loading the catalog throws", async () => {
		const { workspace, fs, created } = makeWorkspaceWithCollisionRepoint();
		jest.spyOn(fs, "getCatalogByPath").mockRejectedValueOnce(new Error("read failed"));

		await expect(workspace.loadCatalogByPath(new Path("broken"))).rejects.toThrow("read failed");

		const { repo, add } = created.get("broken");
		await fp.write(new Path("broken/after.md"), "# After\n");
		await repo.flushGitStaging();
		expect(add).not.toHaveBeenCalled();
	});

	test("Catalog.update preserves repo subscriptions when keeping the same repo and unsubscribes previous repo on replacement", async () => {
		await fp.write(new Path("docs/.doc-root.yaml"), "title: Docs\n");
		await fp.write(new Path("docs/a.md"), "# A\n");
		const { workspace } = makeWorkspaceWithCollisionRepoint();
		const catalog = await workspace.loadCatalogByPath(new Path("docs"));
		const initialRepo = catalog.repo;
		const unsubscribeEventsSpy = jest.spyOn(initialRepo, "unsubscribeEvents");
		const setRepositorySpy = jest.spyOn(catalog, "setRepository");
		const repositorySetHandler = jest.fn();
		catalog.events.on("repository-set", repositorySetHandler);

		await catalog.update();

		expect(setRepositorySpy).not.toHaveBeenCalled();
		expect(repositorySetHandler).not.toHaveBeenCalled();
		expect(unsubscribeEventsSpy).not.toHaveBeenCalled();
		expect(catalog.repo).toBe(initialRepo);

		const { repo: otherRepo } = makeRepo(new Path("docs"));
		const reloaded = {
			name: catalog.name,
			basePath: catalog.basePath,
			repo: otherRepo,
		};
		Reflect.set(reloaded, "_rootCategory", Reflect.get(catalog, "_rootCategory"));
		Reflect.get(catalog, "_update").call(catalog, reloaded as unknown as Catalog);

		expect(unsubscribeEventsSpy).toHaveBeenCalledTimes(1);
		expect(catalog.repo).toBe(otherRepo);
		expect(setRepositorySpy).not.toHaveBeenCalled();
		expect(repositorySetHandler).not.toHaveBeenCalled();
	});
});
