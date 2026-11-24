import { createEventEmitter, type Event } from "@core/Event/EventEmitter";
import type { OperationState } from "@core/Operations/Operation";
import type ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import FetchService from "@core-ui/ApiServices/FetchService";
import readResponseError from "@core-ui/ApiServices/readResponseError";
import type FetchResponse from "@core-ui/ApiServices/Types/FetchResponse";
import MimeTypes from "@core-ui/ApiServices/Types/MimeTypes";
import GitIndexService from "@core-ui/ContextServices/GitIndexService";
import { extractCatalogName } from "@core-ui/utils/extractCatalogName";
import ErrorConfirmService from "@ext/errorHandlers/client/ErrorConfirmService";
import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import SyncService from "@ext/git/actions/Sync/logic/SyncService";
import isCancelledOperation from "@ext/git/core/GitCommands/errors/logic/isCancelledOperation";
import GitErrorCode from "@ext/git/core/GitCommands/errors/model/GitErrorCode";
import t from "@ext/localization/locale/translate";

type PublishServiceEvents = Event<"start"> &
	Event<"finish"> &
	Event<"error", { error: DefaultError; apiUrlCreator: ApiUrlCreator }>;

const PUBLISH_ATTEMPTS_COUNT = 2;

const syncCatalog = (apiUrlCreator: ApiUrlCreator) =>
	new Promise<boolean>((resolve) => {
		const cleanup = () => {
			SyncService.events.off(finishToken);
			SyncService.events.off(errorToken);
			SyncService.events.off(conflictResolvedToken);
			SyncService.events.off(conflictAbortedToken);
		};
		const finishToken = SyncService.events.on("finish", ({ syncData }) => {
			cleanup();
			resolve(syncData.mergeData.ok);
		});
		const errorToken = SyncService.events.on("error", () => {
			cleanup();
			resolve(false);
		});
		const conflictResolvedToken = SyncService.events.on("conflict-resolved", () => {
			cleanup();
			resolve(true);
		});
		const conflictAbortedToken = SyncService.events.on("conflict-aborted", () => {
			cleanup();
			resolve(false);
		});
		void SyncService.sync(apiUrlCreator);
	});

const getPublishError = async (response: FetchResponse): Promise<DefaultError> =>
	(await readResponseError(response)) ?? new DefaultError(t("git.publish.error.unknown"));

const publishing = new Set<string>();

/**
 * `pastConflicts`: a sync's conflicts are open and the files published are outside them. Syncing
 * first would run into the very conflicts the reader is publishing around.
 */
const runPublish = async (
	apiUrlCreator: ApiUrlCreator,
	message: string,
	files: string[],
	pastConflicts: boolean,
): Promise<boolean> => {
	await PublishEmitter.events.emit("start", {});

	if (!pastConflicts && !(await syncCatalog(apiUrlCreator))) return false;

	const endpoint = apiUrlCreator.getStoragePublishUrl();
	for (let attempt = 0; attempt < PUBLISH_ATTEMPTS_COUNT; attempt++) {
		const isLastAttempt = attempt === PUBLISH_ATTEMPTS_COUNT - 1;
		const res = await FetchService.fetch<DefaultError>(
			endpoint,
			JSON.stringify({ message, filePaths: files }),
			MimeTypes.json,
			undefined,
			isLastAttempt,
		);
		if (res.ok) {
			await PublishEmitter.events.emit("finish", {});
			return true;
		}

		const error = await getPublishError(res);
		if (isCancelledOperation(error)) return false;
		if (!pastConflicts && attempt === 0 && error.props?.errorCode === GitErrorCode.PushRejectedError) {
			if (!(await syncCatalog(apiUrlCreator))) return false;
			continue;
		}
		if (!isLastAttempt) ErrorConfirmService.notify(error);
		await PublishEmitter.events.emit("error", { error, apiUrlCreator });
		return false;
	}

	return false;
};

export const PublishEmitter = {
	async publish(
		apiUrlCreator: ApiUrlCreator,
		message: string,
		files: string[],
		pastConflicts = false,
	): Promise<boolean> {
		const catalogName = extractCatalogName(apiUrlCreator.catalogName);
		publishing.add(catalogName);
		try {
			return await runPublish(apiUrlCreator, message, files, pastConflicts);
		} finally {
			publishing.delete(catalogName);
		}
	},

	/** Whether a publish started in this window is going for the catalog: its command answers for it. */
	isPublishing(catalogName: string): boolean {
		return publishing.has(catalogName);
	},

	/**
	 * The end of a publish that no command of this window answers for — one found going after the window
	 * was reloaded. Its operation carries the error the way a failed command does: as the serialized object.
	 */
	async settle(apiUrlCreator: ApiUrlCreator, operation: OperationState): Promise<void> {
		GitIndexService.refresh();
		if (operation.status === "done") await PublishEmitter.events.emit("finish", {});
		if (operation.status !== "error") return;

		const error = operation.error as unknown as DefaultError;
		ErrorConfirmService.notify(error);
		await PublishEmitter.events.emit("error", { error, apiUrlCreator });
	},

	events: createEventEmitter<PublishServiceEvents>(),
};
