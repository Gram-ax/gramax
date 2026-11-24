import GitMergeStatus from "@ext/git/actions/MergeConflictHandler/model/GitMergeStatus";
import GitCommands from "@ext/git/core/GitCommands/GitCommands";
import type GitSourceData from "@ext/git/core/model/GitSourceData.schema";
import { TEST_GIT_FIXTURES_PATH } from "@ext/git/test/testGitFixturesPath";
import SourceType from "@ext/storage/logic/SourceDataProvider/model/SourceType";
import DiskFileProvider from "../../../../../logic/FileProvider/DiskFileProvider/DiskFileProvider";
import Path from "../../../../../logic/FileProvider/Path/Path";
import GitStorage from "../GitStorage";

const gitCommandsFetchMock = jest.spyOn(GitCommands.prototype, "fetch").mockImplementation(() => {
	return Promise.resolve();
});

const dfp = new DiskFileProvider(TEST_GIT_FIXTURES_PATH);

const repNameWithoutSubmodules = "remoteRep_local_no_submodules_for_test";

let storage: GitStorage;
let git: GitCommands;

const mockUserData: GitSourceData = {
	sourceType: SourceType.git,
	userEmail: "test-email@email.com",
	userName: "test user",
	domain: "http://localhost:8174",
	token: "",
};

describe("GitStorage", () => {
	beforeEach(() => {
		gitCommandsFetchMock.mockClear();
	});

	describe("init on a plain Git source, which has no provider API", () => {
		const repoName = "plain_git_init_for_test";

		beforeEach(async () => {
			await dfp.mkdir(new Path(repoName));
			await new GitCommands(dfp, new Path(repoName)).init(mockUserData);
		});
		afterEach(async () => {
			await dfp.delete(new Path(repoName));
		});

		test("links the catalog to the repository from the link and pushes it there", async () => {
			const push = jest.spyOn(GitCommands.prototype, "push").mockResolvedValue(undefined);
			const source: GitSourceData = { ...mockUserData, domain: "git.example.com", protocol: "https" };

			await GitStorage.init(new Path(repoName), dfp, { source, group: "docs", name: "handbook" });

			expect(await new GitCommands(dfp, new Path(repoName)).getRemoteUrl()).toBe(
				"https://git.example.com/docs/handbook.git",
			);
			expect(push).toHaveBeenCalledTimes(1);
			push.mockRestore();
		});
	});

	describe("Репозиторий без сабмодулей", () => {
		beforeEach(async () => {
			await dfp.copy(new Path("remoteRep_local_no_submodules"), new Path(repNameWithoutSubmodules));
			git = new GitCommands(dfp, new Path(repNameWithoutSubmodules));
			storage = new GitStorage(new Path(repNameWithoutSubmodules), dfp);

			await git.reset({ mode: "hard", head: await git.getParentCommit(await git.getHeadCommit()) });
		});
		afterEach(async () => {
			await dfp.delete(new Path(repNameWithoutSubmodules));
		});

		describe("pull", () => {
			test("без конфилктов", async () => {
				const hashBefore = (await git.getHeadCommit()).toString();

				const conflicts = await storage.pull(mockUserData);

				expect(conflicts).toEqual([]);
				expect((await git.getHeadCommit()).toString()).not.toBe(hashBefore);
			});

			test("с конфилктом", async () => {
				const hashBefore = (await git.getHeadCommit()).toString();
				await dfp.write(new Path([repNameWithoutSubmodules, "main.txt"]), "new change");
				await git.add();
				await git.commit("", mockUserData);

				const conflicts = await storage.pull(mockUserData);

				expect(conflicts).toMatchObject([{ path: "main.txt", status: GitMergeStatus.BothModified }]);

				const newContent = await dfp.read(new Path([repNameWithoutSubmodules, "main.txt"]));
				expect((await git.getHeadCommit()).toString()).not.toBe(hashBefore);
				expect(newContent).toContain("<<<<<<<");
				expect(newContent).toContain("=======");
				expect(newContent).toContain(">>>>>>>");
			});
		});
		test("push", async () => {
			await storage.pull(mockUserData);
			await dfp.write(new Path([repNameWithoutSubmodules, "new_file.txt"]), "new file content");
			await git.add();
			await git.commit("", mockUserData);

			await storage.push(mockUserData);

			// libgit2 moves the remote-tracking ref only once the remote has taken the push.
			expect((await git.getHeadCommit("origin/master")).toString()).toBe((await git.getHeadCommit()).toString());
		});
	});
});
