/** @jest-environment node */
import type { RunningOperation } from "@app/resolveModule/rustcall/running";
import * as running from "@app/resolveModule/rustcall/running";
import DiskFileProvider from "@core/FileProvider/DiskFileProvider/DiskFileProvider";
import Path from "@core/FileProvider/Path/Path";
import GitError from "@ext/git/core/GitCommands/errors/GitError";
import { LibGit2Error } from "@ext/git/core/GitCommands/errors/LibGit2Error";
import GitErrorCode from "@ext/git/core/GitCommands/errors/model/GitErrorCode";
import GitCommands from "@ext/git/core/GitCommands/GitCommands";
import LibGit2Commands from "@ext/git/core/GitCommands/LibGit2Commands";
import type { RemoteProgress } from "@ext/git/core/GitCommands/model/GitCommandsModel";
import GitStorage from "@ext/git/core/GitStorage/GitStorage";

const fp = new DiskFileProvider("/ws");
const repoPath = new Path("docs");
const push: RunningOperation = { id: 7, kind: "push", repoPath: "/ws/docs" };

const negotiating: RemoteProgress = {
	type: "push",
	data: {
		id: 7,
		phase: "negotiating",
		objectsHandled: 0,
		totalObjects: 1,
		bytes: 0,
		uploadSpeedBytes: 0,
		sentBytes: 0,
		totalBytes: 0,
	},
};

describe("calls the desktop backend is still running", () => {
	afterEach(() => jest.restoreAllMocks());

	test("the list comes from the rust call layer", async () => {
		jest.spyOn(running, "listRunning").mockResolvedValue([push]);

		await expect(GitStorage.listRunning(fp, fp.rootPath)).resolves.toEqual([push]);
	});

	test("a push is found by the path the push of this repository sends", async () => {
		const sent = jest.fn();
		jest.spyOn(running, "listRunning").mockResolvedValue([]);
		const git = await import("@ext/git/core/GitCommands/LibGit2IntermediateCommands");
		jest.spyOn(git, "push").mockImplementation(async (args) => sent(args.repoPath));
		await new GitCommands(fp, repoPath).push({} as never);
		const [[sentPath]] = sent.mock.calls;

		expect(GitStorage.runningPushAt(fp, repoPath, [{ ...push, repoPath: sentPath }])).toBeDefined();
		expect(GitStorage.runningPushAt(fp, new Path("other"), [{ ...push, repoPath: sentPath }])).toBeUndefined();
		expect(
			GitStorage.runningPushAt(fp, repoPath, [{ ...push, kind: "clone", repoPath: sentPath }]),
		).toBeUndefined();
	});

	test("following a push hands its events over and tells how it ended", async () => {
		const attach = jest.spyOn(running, "attachRunning").mockImplementation(async (_operation, { onProgress }) => {
			onProgress(negotiating);
			return true;
		});
		const onProgress = jest.fn();

		await expect(GitStorage.followRunningPush(fp, repoPath, push, onProgress)).resolves.toBe(true);

		expect(attach.mock.calls[0][0]).toEqual(push);
		expect(onProgress).toHaveBeenCalledWith(negotiating);
	});

	test("a followed push that the storage declined fails the way a push does", async () => {
		const declined = new LibGit2Error(
			"git (push, 1, 12, 21)",
			"failed to push; refname: refs/heads/main; status: pre-receive hook declined",
			1,
			12,
			21,
			"push",
			{ repoPath: push.repoPath },
		);
		jest.spyOn(LibGit2Commands.prototype, "attachRunning").mockRejectedValue(declined);
		jest.spyOn(GitCommands.prototype, "getRemoteUrl").mockResolvedValue("https://gitlab.example.com/docs.git");

		const failure = await GitStorage.followRunningPush(fp, repoPath, push, jest.fn()).catch((error) => error);

		expect(failure).toBeInstanceOf(GitError);
		expect(failure.props).toMatchObject({
			errorCode: GitErrorCode.PushDeclinedByRemoteError,
			repositoryPath: "docs",
			remoteUrl: "https://gitlab.example.com/docs.git",
		});
	});
});
