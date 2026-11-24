/**
 * @jest-environment node
 */

import "@core/utils/asyncUtils";
import { execSync } from "node:child_process";
import DiskFileProvider from "@core/FileProvider/DiskFileProvider/DiskFileProvider";
import Path from "@core/FileProvider/Path/Path";
import GitCommands from "@ext/git/core/GitCommands/GitCommands";
import GitStorage from "@ext/git/core/GitStorage/GitStorage";
import type GitSourceData from "@ext/git/core/model/GitSourceData.schema";
import RepositoryProvider from "@ext/git/core/Repository/RepositoryProvider";
import { TEST_GIT_FIXTURES_PATH } from "@ext/git/test/testGitFixturesPath";
import t from "@ext/localization/locale/translate";
import SourceType from "@ext/storage/logic/SourceDataProvider/model/SourceType";
import { join } from "path";
import getAllSyncCount from "./getAllSyncCount";

const REPO_NAME = "remoteRep_sync_count_for_test";
const repoPath = new Path(REPO_NAME);
const dfp = new DiskFileProvider(TEST_GIT_FIXTURES_PATH);

const source: GitSourceData = {
	sourceType: SourceType.git,
	userEmail: "test-email@email.com",
	userName: "test user",
	domain: "http://localhost:8174",
	token: "",
};

// Through the real GitStorage: its fetch counts the changes right after fetching.
const syncCount = async () => {
	const storage = new GitStorage(repoPath, dfp);
	const workspace = { getAllCatalogs: () => new Map([["catalog", { repo: { storage }, behavior: {} }]]) };
	Reflect.set(getAllSyncCount, "_app", { wm: { current: () => workspace }, rp: { getSourceData: () => source } });

	const counts = await getAllSyncCount.do({ ctx: {} as never, shouldFetch: true });
	return counts.catalog;
};

describe("storage/getAllSyncCount through the real storage", () => {
	beforeEach(async () => {
		await RepositoryProvider.resetRepo();
		await dfp.copy(new Path("remoteRep_local_no_submodules"), repoPath);
	});

	afterEach(async () => {
		await RepositoryProvider.resetRepo();
		await dfp.delete(repoPath);
	});

	test("a count that fails after a successful fetch keeps the catalog out of the result, as before", async () => {
		execSync("git checkout --quiet --detach", { cwd: join(TEST_GIT_FIXTURES_PATH, REPO_NAME) });
		await RepositoryProvider.resetRepo();

		expect(await syncCount()).toBeUndefined();
	});

	test("a failed fetch shows its own text", async () => {
		await new GitCommands(dfp, repoPath).setConfigVal("remote.origin.url", {
			kind: "str",
			val: "http://localhost:8174/missingRep.git",
		});
		await RepositoryProvider.resetRepo();

		const { errorMessage } = await syncCount();

		expect(errorMessage).toContain("localhost:8174/missingRep.git");
		expect(errorMessage).not.toMatch(/<|Args/);
		expect(errorMessage).not.toBe(t("unable-to-get-sync-count"));
	});
});
