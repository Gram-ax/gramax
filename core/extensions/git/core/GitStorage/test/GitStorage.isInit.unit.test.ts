/** @jest-environment node */

import ApplicationCache from "@app/cache/ApplicationCache";
import DiskFileProvider from "@core/FileProvider/DiskFileProvider/DiskFileProvider";
import Path from "@core/FileProvider/Path/Path";
import OperationRegistry from "@core/Operations/OperationRegistry";
import GitCommands from "@ext/git/core/GitCommands/GitCommands";
import * as nativeCommands from "@ext/git/core/GitCommands/LibGit2IntermediateCommands";
import GitStorage from "@ext/git/core/GitStorage/GitStorage";
import BrokenRepository from "@ext/git/core/Repository/BrokenRepository";
import RepositoryProvider from "@ext/git/core/Repository/RepositoryProvider";

const notARepository = () => Promise.reject(new Error("could not find repository at '/ws/docs'"));

const fp = new DiskFileProvider("/ws");
const path = new Path("docs");

afterEach(() => jest.restoreAllMocks());

describe("a folder without git", () => {
	beforeEach(() => {
		jest.spyOn(nativeCommands, "setBare").mockResolvedValue(false);
		jest.spyOn(GitCommands.prototype, "isInit").mockResolvedValue(false);
		jest.spyOn(GitCommands.prototype, "isBare").mockImplementation(notARepository);
	});

	test("is not a storage, and its remotes are not asked for", async () => {
		const hasRemote = jest.spyOn(GitCommands.prototype, "hasRemote").mockImplementation(notARepository);

		await expect(GitStorage.isInit(fp, path)).resolves.toBe(false);
		expect(hasRemote).not.toHaveBeenCalled();
	});

	test("still opens as a broken repository with no storage, which the catalog shows as unpublished", async () => {
		jest.spyOn(GitCommands.prototype, "hasRemote").mockImplementation(notARepository);
		const rp = new RepositoryProvider(null, new OperationRegistry(), new ApplicationCache());

		const repo = await rp.getRepositoryByPath(path, fp);

		expect(repo).toBeInstanceOf(BrokenRepository);
		expect(repo.storage).toBeFalsy();
		expect((repo as BrokenRepository).error.message).toContain("could not find repository");
	});
});

describe("a folder with git", () => {
	beforeEach(() => {
		jest.spyOn(GitCommands.prototype, "isInit").mockResolvedValue(true);
	});

	test("is a storage when it has a remote", async () => {
		jest.spyOn(GitCommands.prototype, "hasRemote").mockResolvedValue(true);

		await expect(GitStorage.isInit(fp, path)).resolves.toBe(true);
	});

	test("is not a storage when it has no remote", async () => {
		jest.spyOn(GitCommands.prototype, "hasRemote").mockResolvedValue(false);

		await expect(GitStorage.isInit(fp, path)).resolves.toBe(false);
	});
});
