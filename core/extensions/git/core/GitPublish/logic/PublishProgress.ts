import type { OperationHandle } from "@core/Operations/Operation";
import type { RemoteProgress } from "@ext/git/core/GitCommands/model/GitCommandsModel";

export type PublishProgress = Extract<RemoteProgress, { type: "push" }>;

/**
 * libgit2 checks the cancel only between its writes of the pack, and the web transport sends the written pack in one
 * request: once it is written or the storage answers, cancelling would not stop the push.
 */
const isPackOnItsWay = ({ data }: PublishProgress, pack: unknown): boolean =>
	data.phase === "remoteMessages" ||
	(data.phase === "uploading" && (!!pack || (data.totalObjects > 0 && data.objectsHandled >= data.totalObjects)));

/**
 * `sideband` texts come between the stage events: reported, each would blank the indicator until the next one.
 */
export const reportPublishProgress = (operation: OperationHandle<PublishProgress>) => {
	let push: PublishProgress;
	let pack: Extract<RemoteProgress, { type: "packUpload" }>["data"];

	const report = (progress: PublishProgress) => {
		if (isPackOnItsWay(progress, pack)) operation.setCancellable(false);
		operation.report(progress);
	};

	return (progress: RemoteProgress): void => {
		if (progress.type === "push") push = progress;
		else if (progress.type === "packUpload") pack = progress.data;
		else return;

		if (!push) return;
		if (!pack || push.data.phase !== "uploading") {
			report(push);
			return;
		}

		const { sentBytes } = push.data;
		report({
			...push,
			data: {
				...push.data,
				sentBytes: sentBytes + pack.loaded,
				totalBytes: sentBytes + pack.total,
				uploadSpeedBytes: pack.uploadSpeedBytes,
			},
		});
	};
};
