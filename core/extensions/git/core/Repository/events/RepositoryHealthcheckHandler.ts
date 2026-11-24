import type { EventHandlerCollection } from "@core/Event/EventHandlerProvider";
import Path from "@core/FileProvider/Path/Path";
import type GitError from "@ext/git/core/GitCommands/errors/GitError";
import { healthcheckEvents } from "@ext/git/core/GitCommands/errors/HealthcheckEvents";
import GitErrorCode from "@ext/git/core/GitCommands/errors/model/GitErrorCode";
import BareRepository from "@ext/git/core/Repository/BareRepository";
import BrokenRepository from "@ext/git/core/Repository/BrokenRepository";
import type Repository from "@ext/git/core/Repository/Repository";
import type RepositoryProvider from "@ext/git/core/Repository/RepositoryProvider";
import { Level, traced } from "@ext/loggers/opentelemetry";
import type { Workspace } from "@ext/workspace/Workspace";

const isBranchNotFound = (error: Error) =>
	(error as GitError).props?.errorCode === GitErrorCode.CurrentBranchNotFoundError;

export default class RepositoryHealthcheckHandler implements EventHandlerCollection {
	private _events = [];
	private _reconnecting = new Set<string>();

	constructor(
		private _workspace: Workspace,
		private _rp: RepositoryProvider,
	) {}

	mount(): void {
		this._events.push(
			healthcheckEvents.on("healthcheck-failed", async ({ repoPath, error }) => {
				await this._onRepositoryHealthcheckFailed(repoPath, error);
			}),
		);
	}

	private async _onRepositoryHealthcheckFailed(repo: string, error: Error): Promise<void> {
		const repoPath = new Path(this._workspace.path()).subDirectory(new Path(repo));
		const entry = repoPath && this._workspace.getBaseCatalogByPath(repoPath);
		if (!entry) return;

		// The load in progress may be the one waiting on the failed git call: reconnect after it, without waiting.
		if (entry.upgrade("entry")?.isLoading) {
			void traced("healthcheck-reconnect-after-load", { level: Level.Internal }, () =>
				this._reconnect(entry.name, error),
			).catch(() => undefined);
			return;
		}

		await this._reconnect(entry.name, error);
	}

	private async _reconnect(name: string, error: Error): Promise<void> {
		const catalog = await this._workspace.getContextlessCatalog(name);

		if (!catalog || catalog.repo instanceof BrokenRepository) return;
		// A bare repository whose branch was pruned on fetch moves itself to the default branch.
		if (catalog.repo instanceof BareRepository && isBranchNotFound(error)) return;

		const path = catalog.repo.path;
		// Git calls made here (the healthcheck, opening the repository) report the same event when they fail:
		// it must not start another reconnect.
		if (this._reconnecting.has(path.value)) return;
		this._reconnecting.add(path.value);

		try {
			const fp = this._workspace.getFileProvider();
			const failure = await this._healthcheck(catalog.repo, error);
			catalog.setRepository(await this._rp.getRepositoryByPath(path, fp, failure));
		} finally {
			this._reconnecting.delete(path.value);
		}
	}

	/**
	 * The failed call may have left a lock behind (`.git/index.lock`, `.git/refs/stash.lock`), which libgit2 never
	 * expires: the healthcheck removes those and checks the objects. Only a repository that still fails it is broken.
	 */
	private async _healthcheck(repo: Repository, error: Error): Promise<Error | undefined> {
		try {
			await repo.gvc.healthcheck();
			return undefined;
		} catch (e) {
			return e ?? error;
		}
	}
}
