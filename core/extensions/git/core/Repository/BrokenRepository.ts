import { XxHash } from "@core/Hash/Hasher";
import isCancelledOperation from "@ext/git/core/GitCommands/errors/logic/isCancelledOperation";
import GitCommands from "@ext/git/core/GitCommands/GitCommands";
import { resetFileLock } from "@ext/git/core/GitCommands/LibGit2IntermediateCommands";
import type { RemoteProgress } from "@ext/git/core/GitCommands/model/GitCommandsModel";
import type GitSourceData from "@ext/git/core/model/GitSourceData.schema";
import BareRepository from "@ext/git/core/Repository/BareRepository";
import { Level, trace } from "@ext/loggers/opentelemetry";
import type { GitStorageCloneResult } from "@ext/storage/logic/StorageProvider";

export type RecoverOptions = {
	data: GitSourceData;
	onProgress: (progress: RemoteProgress) => void;
	/** Called once the recovery can be stopped, with the way to stop it. */
	onCancellable: (cancel: () => Promise<boolean>) => void;
};

export default class BrokenRepository extends BareRepository {
	private _error: Error;

	get error() {
		return this._error;
	}

	withError(error: Error) {
		// V8 keeps an unread stack as frames with the closures that were running, for as long as the error lives.
		let cause: unknown = error;
		for (let depth = 0; cause instanceof Error && depth < 8; depth++, cause = cause.cause) void cause.stack;
		this._error = error;
		return this;
	}

	@trace({ level: Level.Internal })
	async recover({ data, onProgress, onCancellable }: RecoverOptions): Promise<GitStorageCloneResult> {
		const cancelToken = XxHash.hasher().hash(this.absolutePath.value).finalize();
		const git = new GitCommands(this._fp, this._repoPath);
		onCancellable(() => git.cancel(cancelToken));

		try {
			await git.recover(data, cancelToken, onProgress);
		} catch (e) {
			if (isCancelledOperation(e)) return { isCancelledByUser: true };
			throw e;
		}
	}

	async resetFileLock() {
		await resetFileLock({ repoPath: this._fp.rootPath.join(this._repoPath).value });
	}
}
