/**
 * @jest-environment node
 */

import DiskFileProvider from "@core/FileProvider/DiskFileProvider/DiskFileProvider";
import Path from "@core/FileProvider/Path/Path";
import { GitCommands } from "@ext/git/core/GitCommands/GitCommands";
import GitVersionControl from "@ext/git/core/GitVersionControl/GitVersionControl";

const cachedReads = ["getAllBranches", "getCurrentBranch", "getCurrentBranchName", "getHeadCommit"] as const;

describe("GitVersionControl cached reads", () => {
	afterEach(() => jest.restoreAllMocks());

	test("update starts no read, the next getter reads again", async () => {
		const reads = cachedReads.map((name) =>
			jest.spyOn(GitCommands.prototype, name).mockResolvedValue(null as never),
		);
		const gvc = new GitVersionControl(new Path("repo"), new DiskFileProvider(__dirname));
		const readAll = () =>
			Promise.all([
				gvc.getAllBranches(),
				gvc.getCurrentBranch(),
				gvc.getCurrentBranchName(),
				gvc.getCurrentVersion(),
			]);

		await readAll();
		await readAll();
		gvc.update();
		for (const read of reads) expect(read).toHaveBeenCalledTimes(1);

		await readAll();
		for (const read of reads) expect(read).toHaveBeenCalledTimes(2);
	});
});
