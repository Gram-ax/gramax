import type { RunningOperation } from "@app/resolveModule/rustcall/running";
import type { EventHandlerCollection } from "@core/Event/EventHandlerProvider";
import type CatalogEntry from "@core/FileStructue/Catalog/CatalogEntry";
import catalogSubject from "@core/Operations/catalogSubject";
import { isSettled } from "@core/Operations/Operation";
import type OperationRegistry from "@core/Operations/OperationRegistry";
import { type PublishProgress, reportPublishProgress } from "@ext/git/core/GitPublish/logic/PublishProgress";
import GitStorage from "@ext/git/core/GitStorage/GitStorage";
import type { Workspace } from "@ext/workspace/Workspace";

/** A push outlives the page that started it: the page loaded next shows it as the publish of its catalog. */
export default class WorkspaceReviveRunningPublish implements EventHandlerCollection {
	constructor(
		private _workspace: Workspace,
		private _operations: OperationRegistry,
	) {}

	mount(): void {
		this._workspace.events.on("on-entries-read", ({ mutableEntries }) => this.revive(mutableEntries.entries));
	}

	async revive(entries: CatalogEntry[]): Promise<void> {
		const fp = this._workspace.getFileProvider();
		const running = await GitStorage.listRunning(fp, fp.rootPath);

		for (const entry of entries) {
			const push = GitStorage.runningPushAt(fp, entry.basePath, running);
			if (push) this._follow(entry, push);
		}
	}

	private _follow(entry: CatalogEntry, push: RunningOperation): void {
		const subject = catalogSubject(this._workspace.path(), entry.name);
		const known = this._operations.find("publish", subject);
		if (known && !isSettled(known.status)) return;

		const fp = this._workspace.getFileProvider();
		this._operations.start<PublishProgress>({ kind: "publish", subject }, async (operation) => {
			await GitStorage.followRunningPush(fp, entry.basePath, push, reportPublishProgress(operation));
		});
	}
}
