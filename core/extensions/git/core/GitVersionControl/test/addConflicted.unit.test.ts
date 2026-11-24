import DiskFileProvider from "@core/FileProvider/DiskFileProvider/DiskFileProvider";
import Path from "@core/FileProvider/Path/Path";
import GitVersionControl from "@ext/git/core/GitVersionControl/GitVersionControl";
import type GitSourceData from "@ext/git/core/model/GitSourceData.schema";
import RepositoryProvider from "@ext/git/core/Repository/RepositoryProvider";
import SourceType from "@ext/storage/logic/SourceDataProvider/model/SourceType";
import { FileStatus } from "@ext/Watchers/model/FileStatus";

const user = {
	sourceType: SourceType.gitHub,
	userEmail: "a@b.c",
	userName: "test",
} as unknown as GitSourceData;
const dfp = new DiskFileProvider(__dirname);
const path = (value: string) => new Path(value);
const repPath = (value: string) => new Path(["addRep", value]);

let gvc: GitVersionControl;

const commit = async (content: string, message: string) => {
	await dfp.write(repPath("1.md"), content);
	await gvc.add([path("1.md")], true);
	await gvc.commit(message, user);
};

const statusOf = async () => (await gvc.getChanges("index")).find((file) => file.path.value.endsWith("1.md"))?.status;

describe("staging a path git still holds as conflicted", () => {
	beforeEach(async () => {
		await dfp.mkdir(path("addRep"));
		await GitVersionControl.init(dfp, path("addRep"), user);
		gvc = new GitVersionControl(path("addRep"), dfp);

		await commit("base\n", "base");
		await gvc.createNewBranch("theirs");
		await commit("theirs\n", "theirs");
		await gvc.checkoutToBranch(user, "master", true);
		await commit("mine\n", "mine");
		await gvc.mergeBranch(user, { theirs: "theirs" });
		expect(await statusOf()).toBe(FileStatus.conflict);
	});

	afterEach(async () => {
		await dfp.delete(path("addRep"));
		await RepositoryProvider.resetRepo();
		gvc = null;
	});

	test("a plain add leaves it unmerged, so the file keeps reading as conflicted", async () => {
		await dfp.write(repPath("1.md"), "settled by hand\n");

		await gvc.add([path("1.md")]);

		expect(await statusOf()).toBe(FileStatus.conflict);
	});

	test("a forced add settles it", async () => {
		await dfp.write(repPath("1.md"), "settled by hand\n");

		await gvc.add([path("1.md")], true);

		expect(await statusOf()).not.toBe(FileStatus.conflict);
	});
});
