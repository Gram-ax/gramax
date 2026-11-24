import { ResponseKind } from "@app/types/ResponseKind";
import catalogSubject from "@core/Operations/catalogSubject";
import type { OperationState } from "@core/Operations/Operation";
import OperationRegistry from "@core/Operations/OperationRegistry";
import GitError from "@ext/git/core/GitCommands/errors/GitError";
import GitErrorCode from "@ext/git/core/GitCommands/errors/model/GitErrorCode";
import type { RemoteProgress } from "@ext/git/core/GitCommands/model/GitCommandsModel";
import type { PublishOptions } from "@ext/git/core/Repository/Repository";
import publish from "./publish";

const WORKSPACE = "/workspace";

const uploading: RemoteProgress = {
	type: "push",
	data: {
		id: 7,
		phase: "uploading",
		objectsHandled: 80,
		totalObjects: 340,
		bytes: 6501171,
		uploadSpeedBytes: 0,
		sentBytes: 6501171,
		totalBytes: 20971520,
	},
};
const sideband: RemoteProgress = { type: "sideband", data: { id: 7, remoteText: "remote: hello" } };

const mountPublish = (repoPublish: (options: PublishOptions) => Promise<void>) => {
	const operations = new OperationRegistry();
	const repo = {
		storage: { getSourceName: jest.fn().mockResolvedValue("origin") },
		mergeRequests: { isCreated: jest.fn().mockResolvedValue(false) },
		publish: jest.fn(repoPublish),
		gc: jest.fn(),
	};
	const workspace = {
		path: () => WORKSPACE,
		config: jest.fn().mockResolvedValue({}),
		getContextlessCatalog: jest.fn().mockResolvedValue({ repo }),
	};
	Reflect.set(publish, "_app", {
		operations,
		rp: { getSourceData: jest.fn().mockReturnValue({}) },
		wm: { current: () => workspace },
	});

	return { operations, repo };
};

const run = (catalogName = "docs") => publish.do({ catalogName, ctx: {} as never, message: "message" });

const operationOf = (operations: OperationRegistry, catalogName = "docs"): OperationState =>
	operations.find("publish", catalogSubject(WORKSPACE, catalogName));

describe("storage/publish", () => {
	test("answers nothing, as before the operation was added", async () => {
		mountPublish(async () => undefined);

		expect(publish.path).toBe("storage/publish");
		expect(publish.kind).toBe(ResponseKind.none);
		await expect(run()).resolves.toBeUndefined();
	});

	test("is a cancellable publish operation whose signal reaches the repository", async () => {
		let seen: OperationState;
		let signal: AbortSignal;
		const { operations } = mountPublish(async (options) => {
			seen = operationOf(operations);
			signal = options.signal;
		});

		await run();

		expect(seen).toMatchObject({ kind: "publish", status: "running", progress: null, cancellable: true });
		expect(signal).toBeInstanceOf(AbortSignal);
		expect(operationOf(operations)).toBeNull();
	});

	test("names the operation by the catalog, whatever scope the request carries", async () => {
		let seen: OperationState;
		const { operations } = mountPublish(async () => {
			seen = operationOf(operations, "docs");
		});

		await run("docs:master");

		expect(seen).toMatchObject({ status: "running" });
	});

	test("reports the stage events of the push as the progress of the operation", async () => {
		let seen: OperationState;
		const { operations } = mountPublish(async ({ onProgress }) => {
			onProgress(uploading);
			seen = operationOf(operations);
		});

		await run();

		expect(seen.progress).toEqual(uploading);
	});

	test("keeps the stage on screen when the storage sends a message", async () => {
		let seen: OperationState;
		const { operations } = mountPublish(async ({ onProgress }) => {
			onProgress(uploading);
			onProgress(sideband);
			seen = operationOf(operations);
		});

		await run();

		expect(seen.progress).toEqual(uploading);
	});

	test("throws what the repository threw and leaves no operation behind", async () => {
		const rejected = new Error("push rejected");
		const { operations } = mountPublish(async () => {
			throw rejected;
		});

		await expect(run()).rejects.toBe(rejected);
		expect(operationOf(operations)).toBeNull();
	});

	test("a second publish of the catalog starts from nothing", async () => {
		const progresses: unknown[] = [];
		const { operations } = mountPublish(async ({ onProgress }) => {
			progresses.push(operationOf(operations).progress);
			onProgress(uploading);
		});

		await run();
		await run();

		expect(progresses).toEqual([null, null]);
	});

	test("the retry after a rejected push is another operation, with an id of its own", async () => {
		const rejected = new GitError(GitErrorCode.PushRejectedError, null, { repositoryPath: "docs" }, "push");
		const attempts: OperationState[] = [];
		const { operations } = mountPublish(async ({ onProgress }) => {
			attempts.push(operationOf(operations));
			onProgress(uploading);
			if (attempts.length === 1) throw rejected;
		});
		const ended: OperationState[] = [];
		operations.onSettled("publish", catalogSubject(WORKSPACE, "docs"), (operation) => ended.push(operation));

		await expect(run()).rejects.toBe(rejected);
		operations.onSettled("publish", catalogSubject(WORKSPACE, "docs"), (operation) => ended.push(operation));
		await run();

		expect(attempts.map((attempt) => attempt.progress)).toEqual([null, null]);
		expect(attempts[1].id).not.toBe(attempts[0].id);
		expect(ended.map(({ id, status }) => [id, status])).toEqual([
			[attempts[0].id, "error"],
			[attempts[1].id, "done"],
		]);
	});
});
