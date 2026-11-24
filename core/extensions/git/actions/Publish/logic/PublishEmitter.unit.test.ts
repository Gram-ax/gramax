import type { OperationState } from "@core/Operations/Operation";
import type ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import FetchService from "@core-ui/ApiServices/FetchService";
import GitIndexService from "@core-ui/ContextServices/GitIndexService";
import ErrorConfirmService from "@ext/errorHandlers/client/ErrorConfirmService";
import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import SyncService from "@ext/git/actions/Sync/logic/SyncService";
import GitErrorCode from "@ext/git/core/GitCommands/errors/model/GitErrorCode";
import type ClientSyncResult from "@ext/git/core/model/ClientSyncResult";
import { PublishEmitter } from "./PublishEmitter";

// biome-ignore lint/style/useNamingConvention: Jest module mock shape
jest.mock("@core-ui/ApiServices/FetchService", () => ({ __esModule: true, default: { fetch: jest.fn() } }));
// biome-ignore lint/style/useNamingConvention: Jest module mock shape
jest.mock("@core-ui/ContextServices/GitIndexService", () => ({ __esModule: true, default: { refresh: jest.fn() } }));
jest.mock("@ext/errorHandlers/client/ErrorConfirmService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest module mock shape
	__esModule: true,
	default: { notify: jest.fn() },
}));
jest.mock("@ext/git/actions/Sync/logic/SyncService", () => {
	const { createEventEmitter } = jest.requireActual("@core/Event/EventEmitter");
	// biome-ignore lint/style/useNamingConvention: Jest module mock shape
	return { __esModule: true, default: { events: createEventEmitter(), sync: jest.fn() } };
});

const fetchMock = FetchService.fetch as jest.Mock;
const apiUrlCreator = {
	catalogName: "docs",
	getStoragePublishUrl: () => "publish-url",
	getStorageSyncUrl: () => "sync-url",
} as unknown as ApiUrlCreator;

type SyncOutcome = "ok" | "error" | "conflict";

const okResponse = () => ({ ok: true });
const errorResponse = (errorCode: string) => ({
	ok: false,
	error: { message: "publish failed", props: { errorCode } },
});
const jsonErrorResponse = (errorCode: string) => ({
	ok: false,
	json: async () => ({ message: "publish failed", props: { errorCode } }),
});

const syncData = (ok: boolean) =>
	({
		mergeData: ok ? { ok: true } : { ok: false, mergeFiles: [] },
		isVersionChanged: false,
		before: "before",
		after: "after",
	}) as ClientSyncResult;

const mockSync = (outcomes: SyncOutcome[]) =>
	(SyncService.sync as jest.Mock).mockImplementation(async () => {
		const outcome = outcomes.shift();
		if (outcome === "error") {
			await SyncService.events.emit("error", { error: new DefaultError("sync failed"), apiUrlCreator });
			return;
		}

		await SyncService.events.emit("finish", { syncData: syncData(outcome !== "conflict") });
	});

beforeEach(() => {
	jest.restoreAllMocks();
	fetchMock.mockReset();
	(ErrorConfirmService.notify as jest.Mock).mockReset();
	(SyncService.sync as jest.Mock).mockReset();
});

test("syncs and retries once when the first publish is rejected", async () => {
	const syncMock = mockSync(["ok", "ok"]);
	fetchMock.mockResolvedValueOnce(errorResponse(GitErrorCode.PushRejectedError)).mockResolvedValueOnce(okResponse());

	await expect(PublishEmitter.publish(apiUrlCreator, "message", ["article.md"])).resolves.toBe(true);

	expect(syncMock).toHaveBeenCalledTimes(2);
	expect(fetchMock).toHaveBeenCalledTimes(2);
	expect(fetchMock.mock.calls[0][4]).toBe(false);
	expect(fetchMock.mock.calls[1][4]).toBe(true);
});

test("sends the commit message in the request body, not the URL (avoids 431 on large change sets)", async () => {
	mockSync(["ok"]);
	fetchMock.mockResolvedValueOnce(okResponse());

	await expect(PublishEmitter.publish(apiUrlCreator, "restructure: move 265 files", ["a.md"])).resolves.toBe(true);

	const body = fetchMock.mock.calls[0][1] as string;
	expect(body).toContain("restructure: move 265 files");
});

test("retries when the first rejection is returned in the response body", async () => {
	const syncMock = mockSync(["ok", "ok"]);
	fetchMock
		.mockResolvedValueOnce(jsonErrorResponse(GitErrorCode.PushRejectedError))
		.mockResolvedValueOnce(okResponse());

	await expect(PublishEmitter.publish(apiUrlCreator, "message", ["article.md"])).resolves.toBe(true);

	expect(syncMock).toHaveBeenCalledTimes(2);
	expect(fetchMock).toHaveBeenCalledTimes(2);
});

test("reports the second rejection without a third publish attempt", async () => {
	const syncMock = mockSync(["ok", "ok"]);
	const error = errorResponse(GitErrorCode.PushRejectedError);
	fetchMock.mockResolvedValueOnce(error).mockResolvedValueOnce(error);
	const onError = jest.fn();
	const errorToken = PublishEmitter.events.on("error", onError);

	await expect(PublishEmitter.publish(apiUrlCreator, "message", ["article.md"])).resolves.toBe(false);

	PublishEmitter.events.off(errorToken);
	expect(syncMock).toHaveBeenCalledTimes(2);
	expect(fetchMock).toHaveBeenCalledTimes(2);
	expect(onError).toHaveBeenCalledTimes(1);
});

test("does not retry another publish error", async () => {
	const syncMock = mockSync(["ok"]);
	const response = errorResponse(GitErrorCode.GitPushError);
	fetchMock.mockResolvedValueOnce(response);

	await expect(PublishEmitter.publish(apiUrlCreator, "message", ["article.md"])).resolves.toBe(false);

	expect(syncMock).toHaveBeenCalledTimes(1);
	expect(fetchMock).toHaveBeenCalledTimes(1);
	expect(fetchMock.mock.calls[0][4]).toBe(false);
	expect(ErrorConfirmService.notify).toHaveBeenCalledWith(response.error);
});

test("does not report a publication cancelled by the user as an error", async () => {
	mockSync(["ok"]);
	fetchMock.mockResolvedValueOnce(errorResponse(GitErrorCode.CancelledOperation));
	const onError = jest.fn();
	const errorToken = PublishEmitter.events.on("error", onError);

	await expect(PublishEmitter.publish(apiUrlCreator, "message", ["article.md"])).resolves.toBe(false);

	PublishEmitter.events.off(errorToken);
	expect(onError).not.toHaveBeenCalled();
	expect(ErrorConfirmService.notify).not.toHaveBeenCalled();
});

test.each<SyncOutcome>(["error", "conflict"])(
	"does not retry publish when the recovery sync ends with %s",
	async (outcome) => {
		const syncMock = mockSync(["ok", outcome]);
		fetchMock.mockResolvedValueOnce(errorResponse(GitErrorCode.PushRejectedError));

		await expect(PublishEmitter.publish(apiUrlCreator, "message", ["article.md"])).resolves.toBe(false);

		expect(syncMock).toHaveBeenCalledTimes(2);
		expect(fetchMock).toHaveBeenCalledTimes(1);
	},
);

describe("a publish of this window", () => {
	test("is known as going from the first step to the answer, for its catalog only", async () => {
		const during: boolean[] = [];
		(SyncService.sync as jest.Mock).mockImplementation(async () => {
			during.push(PublishEmitter.isPublishing("docs"));
			await SyncService.events.emit("finish", { syncData: syncData(true) });
		});
		fetchMock.mockImplementation(async () => {
			during.push(PublishEmitter.isPublishing("docs"), PublishEmitter.isPublishing("other"));
			return okResponse();
		});

		expect(PublishEmitter.isPublishing("docs")).toBe(false);
		await PublishEmitter.publish(apiUrlCreator, "message", ["article.md"]);

		expect(during).toEqual([true, true, false]);
		expect(PublishEmitter.isPublishing("docs")).toBe(false);
	});

	test("is known by the catalog, whatever scope its address carries", async () => {
		const during: boolean[] = [];
		mockSync(["ok"]);
		fetchMock.mockImplementation(async () => {
			during.push(PublishEmitter.isPublishing("docs"));
			return okResponse();
		});

		await PublishEmitter.publish({ ...apiUrlCreator, catalogName: "docs:master" } as ApiUrlCreator, "message", []);

		expect(during).toEqual([true]);
	});

	test.each<[string, () => void]>([
		["the sync before it fails", () => mockSync(["error"])],
		[
			"the storage refuses it",
			() => {
				mockSync(["ok"]);
				fetchMock.mockResolvedValueOnce(errorResponse(GitErrorCode.GitPushError));
			},
		],
		[
			"the request itself fails",
			() => {
				mockSync(["ok"]);
				fetchMock.mockRejectedValueOnce(new Error("no connection"));
			},
		],
	])("is over when %s", async (_name, arrange) => {
		arrange();

		await PublishEmitter.publish(apiUrlCreator, "message", ["article.md"]).catch(() => undefined);

		expect(PublishEmitter.isPublishing("docs")).toBe(false);
	});
});

describe("a publish no command of this window answers for", () => {
	const settled = (patch: Partial<OperationState>): OperationState => ({
		id: "op-1",
		kind: "publish",
		subject: "docs",
		status: "done",
		progress: null,
		seq: 3,
		cancellable: false,
		error: null,
		...patch,
	});

	const listen = () => {
		const onFinish = jest.fn();
		const onError = jest.fn();
		const tokens = [PublishEmitter.events.on("finish", onFinish), PublishEmitter.events.on("error", onError)];
		return { onFinish, onError, tokens };
	};

	test("finishes like any publish when its operation ended well", async () => {
		const { onFinish, onError, tokens } = listen();

		await PublishEmitter.settle(apiUrlCreator, settled({ status: "done" }));

		expect(tokens).toHaveLength(2);
		expect(onFinish).toHaveBeenCalledTimes(1);
		expect(onError).not.toHaveBeenCalled();
		expect(ErrorConfirmService.notify).not.toHaveBeenCalled();
	});

	test("shows the error of its operation and reports it like the error of a command", async () => {
		const { onFinish, onError, tokens } = listen();
		const error = {
			message: "publish failed",
			props: { errorCode: GitErrorCode.PushDeclinedByRemoteError },
		} as OperationState["error"];

		await PublishEmitter.settle(apiUrlCreator, settled({ status: "error", error }));

		expect(tokens).toHaveLength(2);
		expect(ErrorConfirmService.notify).toHaveBeenCalledWith(error);
		expect(onError).toHaveBeenCalledWith({ error, apiUrlCreator });
		expect(onFinish).not.toHaveBeenCalled();
	});

	test("says nothing about an operation that was cancelled", async () => {
		const { onFinish, onError, tokens } = listen();

		await PublishEmitter.settle(apiUrlCreator, settled({ status: "cancelled" }));

		expect(tokens).toHaveLength(2);
		expect(onFinish).not.toHaveBeenCalled();
		expect(onError).not.toHaveBeenCalled();
		expect(ErrorConfirmService.notify).not.toHaveBeenCalled();
	});

	test.each(["done", "error", "cancelled"] as const)(
		"reads the index again once its operation is %s: a cancelled or failed publish rolled its commit back",
		async (status) => {
			jest.mocked(GitIndexService.refresh).mockClear();

			await PublishEmitter.settle(apiUrlCreator, settled({ status }));

			expect(GitIndexService.refresh).toHaveBeenCalledTimes(1);
		},
	);
});
