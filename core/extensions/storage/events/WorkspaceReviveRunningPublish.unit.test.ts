/** @jest-environment node */
import type { RunningOperation } from "@app/resolveModule/rustcall/running";
import DiskFileProvider from "@core/FileProvider/DiskFileProvider/DiskFileProvider";
import Path from "@core/FileProvider/Path/Path";
import type CatalogEntry from "@core/FileStructue/Catalog/CatalogEntry";
import catalogSubject from "@core/Operations/catalogSubject";
import type { OperationState } from "@core/Operations/Operation";
import OperationRegistry from "@core/Operations/OperationRegistry";
import GitError from "@ext/git/core/GitCommands/errors/GitError";
import GitErrorCode from "@ext/git/core/GitCommands/errors/model/GitErrorCode";
import type { RemoteProgress } from "@ext/git/core/GitCommands/model/GitCommandsModel";
import GitStorage from "@ext/git/core/GitStorage/GitStorage";
import WorkspaceReviveRunningPublish from "@ext/storage/events/WorkspaceReviveRunningPublish";
import type { Workspace } from "@ext/workspace/Workspace";

const WORKSPACE = "workspace-id";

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
const lfsStage: RemoteProgress = {
	type: "push",
	data: {
		id: 7,
		phase: "lfs",
		objectsHandled: 0,
		totalObjects: 1,
		bytes: 5,
		uploadSpeedBytes: 0,
		sentBytes: 5,
		totalBytes: 20971520,
	},
};
const lfsDownload: RemoteProgress = {
	type: "lfs",
	data: {
		totalBytes: 10,
		totalObjects: 1,
		bytesHandled: 5,
		objectsHandled: 0,
		nextObjectSize: 10,
		downloadSpeedBytes: 0,
	},
};
const sideband: RemoteProgress = { type: "sideband", data: { id: 7, remoteText: "remote: hello" } };

const entry = (name: string) => ({ name, basePath: new Path(name) }) as CatalogEntry;

const running = (kind: RunningOperation["kind"], repoPath: string): RunningOperation => ({ id: 7, kind, repoPath });

type Follow = { push: RunningOperation; report: (progress: RemoteProgress) => void; end: (error?: Error) => void };

const mount = (calls: RunningOperation[]) => {
	const fp = new DiskFileProvider("/ws");
	const operations = new OperationRegistry();
	const workspace = { path: () => WORKSPACE, getFileProvider: () => fp } as unknown as Workspace;
	const follows: Follow[] = [];

	jest.spyOn(GitStorage, "listRunning").mockResolvedValue(calls);
	jest.spyOn(GitStorage, "followRunningPush").mockImplementation(
		(_fp, _path, push, report) =>
			new Promise<boolean>((resolve, reject) => {
				follows.push({ push, report, end: (error) => (error ? reject(error) : resolve(true)) });
			}),
	);

	const operationOf = (catalogName: string): OperationState =>
		operations.find("publish", catalogSubject(WORKSPACE, catalogName));

	return { handler: new WorkspaceReviveRunningPublish(workspace, operations), operations, follows, operationOf };
};

const settle = async () => {
	for (let turn = 0; turn < 20; turn++) await Promise.resolve();
};

describe("WorkspaceReviveRunningPublish", () => {
	afterEach(() => jest.restoreAllMocks());

	it("starts nothing when the backend runs no call", async () => {
		const { handler, follows, operationOf } = mount([]);

		await handler.revive([entry("docs")]);

		expect(follows).toEqual([]);
		expect(operationOf("docs")).toBeNull();
	});

	it("shows a push still running in a catalog as its publish operation", async () => {
		const push = running("push", "/ws/docs");
		const { handler, follows, operationOf } = mount([push]);

		await handler.revive([entry("docs"), entry("other")]);

		expect(operationOf("docs")).toMatchObject({ kind: "publish", status: "running", cancellable: false });
		expect(operationOf("other")).toBeNull();
		expect(follows.map((follow) => follow.push)).toEqual([push]);
	});

	it.each([
		["with a trailing slash", "/ws/docs/"],
		["with a trailing backslash", "/ws/docs\\"],
	])("finds the catalog of a push whose path comes %s", async (_name, repoPath) => {
		const { handler, operationOf } = mount([running("push", repoPath)]);

		await handler.revive([entry("docs")]);

		expect(operationOf("docs")).toMatchObject({ status: "running" });
	});

	it.each([
		["a push of a catalog whose name only starts the same", running("push", "/ws/docs-archive")],
		["a push in a folder inside the catalog", running("push", "/ws/docs/nested")],
		["a push of a catalog of another workspace", running("push", "/elsewhere/docs")],
		["a clone into the catalog", running("clone", "/ws/docs")],
		["a recover of the catalog", running("recover", "/ws/docs")],
	])("leaves %s alone", async (_name, call) => {
		const { handler, follows, operationOf } = mount([call]);

		await handler.revive([entry("docs")]);

		expect(follows).toEqual([]);
		expect(operationOf("docs")).toBeNull();
	});

	it("reports the stage events of the push and keeps the messages of the storage and LFS downloads out", async () => {
		const { handler, follows, operationOf } = mount([running("push", "/ws/docs")]);
		await handler.revive([entry("docs")]);

		follows[0].report(lfsStage);
		expect(operationOf("docs").progress).toEqual(lfsStage);

		follows[0].report(uploading);
		follows[0].report(sideband);
		follows[0].report(lfsDownload);
		expect(operationOf("docs").progress).toEqual(uploading);
	});

	it("ends the operation when the push ends well", async () => {
		const { handler, follows, operationOf } = mount([running("push", "/ws/docs")]);
		await handler.revive([entry("docs")]);

		follows[0].end();
		await settle();

		expect(operationOf("docs")).toBeNull();
	});

	it("keeps the error of a push that failed", async () => {
		const { handler, follows, operationOf } = mount([running("push", "/ws/docs")]);
		await handler.revive([entry("docs")]);

		follows[0].end(new GitError(GitErrorCode.PushDeclinedByRemoteError, null, { repositoryPath: "docs" }, "push"));
		await settle();

		expect(operationOf("docs")).toMatchObject({
			status: "error",
			error: { props: { errorCode: GitErrorCode.PushDeclinedByRemoteError } },
		});
	});

	it("does not start a second operation for a push it already follows", async () => {
		const { handler, follows, operationOf } = mount([running("push", "/ws/docs")]);
		await handler.revive([entry("docs")]);
		const first = operationOf("docs");

		await handler.revive([entry("docs")]);

		expect(follows).toHaveLength(1);
		expect(operationOf("docs").id).toBe(first.id);
	});

	it("follows the push anew after an earlier one failed", async () => {
		const { handler, follows, operationOf } = mount([running("push", "/ws/docs")]);
		await handler.revive([entry("docs")]);
		follows[0].end(new Error("failed"));
		await settle();

		await handler.revive([entry("docs")]);

		expect(follows).toHaveLength(2);
		expect(operationOf("docs")).toMatchObject({ status: "running", error: null });
	});

	it("mounts on the entries the workspace has read", async () => {
		const { handler, operationOf } = mount([running("push", "/ws/docs")]);
		const on = jest.fn();
		Reflect.set(handler, "_workspace", {
			path: () => WORKSPACE,
			getFileProvider: () => new DiskFileProvider("/ws"),
			events: { on },
		});

		handler.mount();
		await on.mock.calls[0][1]({ mutableEntries: { entries: [entry("docs")] } });

		expect(on.mock.calls[0][0]).toBe("on-entries-read");
		expect(operationOf("docs")).toMatchObject({ status: "running" });
	});
});
