/**
 * @jest-environment node
 */
import ApplicationCache from "@app/cache/ApplicationCache";

import DiskFileProvider from "@core/FileProvider/DiskFileProvider/DiskFileProvider";
import Path from "@core/FileProvider/Path/Path";
import isCancelledOperation from "@ext/git/core/GitCommands/errors/logic/isCancelledOperation";
import GitCommands from "@ext/git/core/GitCommands/GitCommands";
import GitStorage from "@ext/git/core/GitStorage/GitStorage";
import type GitVersionControl from "@ext/git/core/GitVersionControl/GitVersionControl";
import type GitSourceData from "@ext/git/core/model/GitSourceData.schema";
import WorkdirRepository from "@ext/git/core/Repository/WorkdirRepository";
import SourceType from "@ext/storage/logic/SourceDataProvider/model/SourceType";
import type Storage from "@ext/storage/logic/Storage";

const source: GitSourceData = {
	sourceType: SourceType.git,
	userEmail: "test-email@email.com",
	userName: "test user",
	domain: "gitlab.example.com",
	token: "",
};

const repoPath = new Path("docs");
const fp = new DiskFileProvider("/workspace");

const mountRepository = () => {
	const storage = { push: jest.fn(), updateSyncCount: jest.fn(), events: { on: jest.fn() } };
	const gvc = {
		commit: jest.fn(),
		update: jest.fn(),
		getChanges: jest.fn().mockResolvedValue([]),
		restoreRepositoryState: jest.fn(),
	};
	const repository = new WorkdirRepository(
		repoPath,
		fp,
		gvc as unknown as GitVersionControl,
		storage as unknown as Storage,
		new ApplicationCache(),
		false,
	);

	return { repository, storage, gvc };
};

describe("progress of a publish", () => {
	afterEach(() => jest.restoreAllMocks());

	test("the repository hands the listener of a publish to the storage", async () => {
		const { repository, storage } = mountRepository();
		const onProgress = jest.fn();
		const signal = new AbortController().signal;

		await repository.publish({ commitMessage: "message", filesToPublish: [], data: source, onProgress, signal });

		expect(storage.push).toHaveBeenCalledWith(source, { onProgress, signal });
	});

	test("restores the committed changes when an aborted push fails", async () => {
		const { repository, storage, gvc } = mountRepository();
		const cancelled = new DOMException("The operation was aborted", "AbortError");
		storage.push.mockRejectedValue(cancelled);

		await expect(
			repository.publish({
				commitMessage: "message",
				filesToPublish: [],
				data: source,
				signal: new AbortController().signal,
			}),
		).rejects.toBe(cancelled);

		expect(gvc.restoreRepositoryState).toHaveBeenCalledTimes(1);
	});

	test("the storage hands the listener to the git push", async () => {
		const push = jest.spyOn(GitCommands.prototype, "push").mockResolvedValue();
		jest.spyOn(GitCommands.prototype, "countChangedFiles").mockResolvedValue({
			pull: 0,
			push: 0,
			changed: 0,
			hasChanges: false,
		});
		const storage = new GitStorage(repoPath, fp);
		jest.spyOn(storage, "getSourceName").mockResolvedValue(source.domain);
		const onProgress = jest.fn();

		await storage.push(source, { onProgress });
		await storage.push(source);

		expect(push.mock.calls).toEqual([
			[source, undefined, onProgress],
			[source, undefined, undefined],
		]);
	});

	test("aborting the signal cancels the native push with its token", async () => {
		let rejectPush: (reason: unknown) => void;
		const push = jest.spyOn(GitCommands.prototype, "push").mockImplementation(
			() =>
				new Promise((_, reject) => {
					rejectPush = reject;
				}),
		);
		const cancel = jest.spyOn(GitCommands.prototype, "cancel").mockResolvedValue(true);
		const storage = new GitStorage(repoPath, fp);
		jest.spyOn(storage, "getSourceName").mockResolvedValue(source.domain);
		const controller = new AbortController();

		const running = storage.push(source, { signal: controller.signal });
		const cancellation = running.catch((error: unknown) => error);
		await new Promise(setImmediate);
		controller.abort();
		const cancelled = new DOMException("The operation was aborted", "AbortError");
		rejectPush(cancelled);

		expect(isCancelledOperation(await cancellation)).toBe(true);
		const cancelToken = push.mock.calls[0][1];
		expect(cancelToken).toBeGreaterThan(0);
		expect(cancel).toHaveBeenCalledWith(cancelToken);
	});

	test("an already aborted signal becomes a publish cancellation without starting git", async () => {
		const push = jest.spyOn(GitCommands.prototype, "push").mockResolvedValue();
		const storage = new GitStorage(repoPath, fp);
		jest.spyOn(storage, "getSourceName").mockResolvedValue(source.domain);
		const controller = new AbortController();
		controller.abort();

		const error = await storage.push(source, { signal: controller.signal }).catch((failure: unknown) => failure);

		expect(isCancelledOperation(error)).toBe(true);
		expect(push).not.toHaveBeenCalled();
	});
});
