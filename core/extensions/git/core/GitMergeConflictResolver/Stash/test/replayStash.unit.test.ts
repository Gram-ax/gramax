import replayStash from "@ext/git/core/GitMergeConflictResolver/Stash/replayStash";
import GitVersionControl from "@ext/git/core/GitVersionControl/GitVersionControl";
import RepositoryProvider from "@ext/git/core/Repository/RepositoryProvider";
import type SourceData from "@ext/storage/logic/SourceDataProvider/model/SourceData";
import SourceType from "@ext/storage/logic/SourceDataProvider/model/SourceType";
import DiskFileProvider from "../../../../../../logic/FileProvider/DiskFileProvider/DiskFileProvider";
import Path from "../../../../../../logic/FileProvider/Path/Path";

const mockUserData: SourceData = {
	sourceType: SourceType.gitHub,
	userEmail: "test-email@email.com",
	userName: "test user",
};

const MINE = "mine, never published";
const TYPED = "typed while the operation ran";

const dfp = new DiskFileProvider(__dirname);
const path = (value: string) => new Path(value);
const repPath = (value: string) => new Path(["replayRep", value]);

let gvc: GitVersionControl;

const write = async (value: string) => {
	await dfp.write(repPath("1.txt"), value);
	await gvc.add([path("1.txt")], true);
};

describe("replayStash", () => {
	beforeEach(async () => {
		await dfp.mkdir(path("replayRep"));
		await GitVersionControl.init(dfp, path("replayRep"), mockUserData);
		gvc = new GitVersionControl(path("replayRep"), dfp);
		await write("init");
		await gvc.commit("init", mockUserData);
	});

	afterEach(async () => {
		await dfp.delete(path("replayRep"));
		await RepositoryProvider.resetRepo();
		gvc = null;
	});

	test("puts the work back when nothing stands at its path", async () => {
		await write(MINE);
		const stash = await gvc.stash();

		await replayStash(gvc, stash);

		expect(await dfp.read(repPath("1.txt"))).toBe(MINE);
	});

	test("puts the work back although something was written at its path since", async () => {
		await write(MINE);
		const stash = await gvc.stash();
		await write(TYPED);

		await replayStash(gvc, stash);

		expect(await dfp.read(repPath("1.txt"))).toContain(MINE);
	});
});
