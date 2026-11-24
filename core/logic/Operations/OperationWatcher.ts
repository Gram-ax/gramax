import { AsyncNotifier } from "@core/utils/AsyncNotifier";
import type { OperationState } from "./Operation";

/** What one `watch` subscriber has not read yet: the latest state per operation, never the history. */
export default class OperationWatcher {
	private _unread = new Map<string, OperationState>();
	private _snapshotDue = false;
	private _notifier = new AsyncNotifier();

	update(operation: OperationState): void {
		this._unread.set(operation.id, operation);
		this._notifier.notify();
	}

	requestSnapshot(): void {
		this._snapshotDue = true;
		this._notifier.notify();
	}

	wake(): void {
		this._notifier.notify();
	}

	takeUpdate(): OperationState | null {
		const oldest = this._unread.values().next();
		if (oldest.done) return null;
		this._unread.delete(oldest.value.id);
		return oldest.value;
	}

	takeSnapshotRequest(): boolean {
		const due = this._snapshotDue;
		this._snapshotDue = false;
		return due;
	}

	wait(): Promise<void> {
		return this._notifier.waitNext();
	}
}
