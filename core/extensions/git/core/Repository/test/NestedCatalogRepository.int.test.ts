/**
 * @jest-environment node
 */

import ApplicationCache from "@app/cache/ApplicationCache";
import MountFileProvider from "@core/FileProvider/MountFileProvider/MountFileProvider";
import Path from "@core/FileProvider/Path/Path";
import FileStructure from "@core/FileStructue/FileStructure";
import GitStorage from "@ext/git/core/GitStorage/GitStorage";
import GitVersionControl from "@ext/git/core/GitVersionControl/GitVersionControl";
import RepositoryProvider from "@ext/git/core/Repository/RepositoryProvider";
import WorkdirRepository from "@ext/git/core/Repository/WorkdirRepository";
import getScopedItemPath from "@ext/git/core/ScopedCatalogs/getScopedItemPath";
import type SourceData from "@ext/storage/logic/SourceDataProvider/model/SourceData";
import SourceType from "@ext/storage/logic/SourceDataProvider/model/SourceType";
import { FileStatus } from "@ext/Watchers/model/FileStatus";

jest.spyOn(GitStorage.prototype, "push").mockImplementation(() => Promise.resolve());

const userData: SourceData = {
	sourceType: SourceType.gitHub,
	userEmail: "test-email@email.com",
	userName: "test user",
};

const repoPath = new Path(".workspace/tools");
const inRepo = (path: string) => repoPath.join(new Path(path));

const fp = MountFileProvider.fromDefault(new Path([__dirname, "__nested"]));
let repo: WorkdirRepository;

const indexPaths = async () => (await repo.gvc.getChanges("index")).map((status) => status.path.value).sort();

describe("A catalog below the workspace root", () => {
	beforeEach(async () => {
		await RepositoryProvider.resetRepo();
		await fp.mkdir(repoPath);
		await GitVersionControl.init(fp.default(), repoPath, userData);
		const gvc = new GitVersionControl(repoPath, fp);
		repo = new WorkdirRepository(repoPath, fp, gvc, new GitStorage(repoPath, fp), new ApplicationCache());
		repo.subscribeFpEvents();

		await fp.write(inRepo(".doc-root.yaml"), "title: Tools\n");
		await fp.write(inRepo("fragments/a.md"), "first");
		await repo.flushGitStaging();
		await repo.publish({
			commitMessage: "init",
			data: userData,
			filesToPublish: [new Path(".doc-root.yaml"), new Path("fragments/a.md")],
		});
	});

	afterEach(async () => {
		repo.unsubscribeEvents();
		await RepositoryProvider.resetRepo();
		await fp.delete(Path.empty);
	});

	test("stages a write under the path relative to its own repository", async () => {
		await fp.write(inRepo("fragments/b.md"), "second");
		await repo.flushGitStaging();

		expect(await indexPaths()).toEqual(["fragments/b.md"]);
	});

	test("ignores writes outside its folder", async () => {
		const add = jest.spyOn(repo.gvc, "add");
		await fp.write(new Path(".workspace/other/c.md"), "outside");
		await fp.write(new Path("tools/fragments/c.md"), "same name, first level");
		await repo.flushGitStaging();

		expect(add).not.toHaveBeenCalled();
		expect(await indexPaths()).toEqual([]);
	});

	test("ignores writes inside its .git folder", async () => {
		const add = jest.spyOn(repo.gvc, "add");
		await fp.write(inRepo(".git/gramax/state.json"), '{"value":"default"}');
		await repo.flushGitStaging();

		expect(add).not.toHaveBeenCalled();
	});

	test("reports status relative to its own repository", async () => {
		await fp.write(inRepo("fragments/a.md"), "changed");
		await fp.write(inRepo("fragments/b.md"), "new");

		const status = await repo.status(false);

		expect(status.map((s) => [s.path.value, s.status]).sort()).toEqual([
			["fragments/a.md", FileStatus.modified],
			["fragments/b.md", FileStatus.new],
		]);
	});

	test("commits the files at their paths relative to its own repository", async () => {
		await fp.write(inRepo("fragments/b.md"), "second");
		await repo.flushGitStaging();
		await repo.publish({ commitMessage: "b", data: userData, filesToPublish: [new Path("fragments/b.md")] });

		expect(await repo.gvc.showLastCommitContent(new Path("fragments/b.md"))).toBe("second");
		expect(await repo.status(false)).toEqual([]);
	});

	test("reads its committed tree by reference", async () => {
		const fs = new FileStructure(fp, false);
		const catalog = await fs.getCatalogByPath(repoPath);
		catalog.setRepository(repo);
		await fp.write(inRepo("fragments/a.md"), "unpublished");

		const scoped = await repo.scopedCatalogs.getScopedCatalog(catalog.basePath, fs, { reference: "master" });
		const article = scoped.findItemByItemPath(getScopedItemPath(catalog, scoped, inRepo("fragments/a.md")));

		expect(scoped.basePath.value).toBe(".workspace/tools:master");
		expect(article.ref.path.value).toBe(".workspace/tools:master/fragments/a.md");
		expect(await fp.read(article.ref.path)).toBe("first");
		expect(await fp.read(inRepo("fragments/a.md"))).toBe("unpublished");

		repo.scopedCatalogs.invalidateCache();
	});
});
