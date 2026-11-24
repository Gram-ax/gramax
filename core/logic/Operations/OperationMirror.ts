import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import type { SerializedError } from "@ext/errorHandlers/logic/serializeError";
import {
	isSettled,
	OperationCancelled,
	type OperationDescriptor,
	type OperationKind,
	type OperationState,
} from "./Operation";
import type OperationRegistry from "./OperationRegistry";

export const MIRROR_CHANNEL = "operations-v1";

export type MirrorChannel = Pick<BroadcastChannel, "postMessage" | "addEventListener">;

/** How long the other window may stay silent, and what the operation fails with once it did. */
export type MirrorSilence = { ms: number; error: () => Error };

const keyOf = (kind: OperationKind, subject: string): string => `${kind}:${subject}`;

/** The failure of an operation as the window that ran it serialized it; it serializes back into the same. */
class RemoteFailure extends DefaultError {
	constructor(private readonly _failure: SerializedError) {
		super(
			_failure.message,
			_failure.cause as Error,
			_failure.props,
			_failure.isWarning,
			_failure.title,
			_failure.icon,
		);
		this.stack = _failure.stack;
	}

	get type() {
		return this._failure.type;
	}
}

/**
 * Shows the windows of one browser each other's operations: the states of the ones going here go out to the
 * channel, and one going in another window is followed here as an operation this window cannot cancel.
 */
export default class OperationMirror {
	private _followed = new Map<string, (remote: OperationState) => void>();
	private _mirrored = new Set<string>();

	constructor(
		private readonly _registry: OperationRegistry,
		private readonly _channel: MirrorChannel,
		private readonly _kinds: OperationKind[],
	) {}

	start(signal?: AbortSignal): void {
		this._channel.addEventListener("message", ({ data }: MessageEvent<OperationState>) => {
			this._followed.get(keyOf(data.kind, data.subject))?.(data);
		});
		void this._tell(signal);
	}

	/** Every `silence.ms` the other window must have said something since the previous check. */
	follow(
		descriptor: OperationDescriptor,
		silence: MirrorSilence,
		onFailure?: (status: "error" | "cancelled") => Promise<void>,
	): void {
		const key = keyOf(descriptor.kind, descriptor.subject);
		const local = this._registry.start({ ...descriptor, cancellable: false }, async (operation) => {
			operation.setStatus("queued");
			try {
				await new Promise<void>((resolve, reject) => {
					let heard = false;
					const check = () => {
						if (!heard) return end(() => reject(silence.error()));
						heard = false;
						timer = setTimeout(check, silence.ms);
					};
					let timer = setTimeout(check, silence.ms);
					const end = (settle: () => void) => {
						clearTimeout(timer);
						this._followed.delete(key);
						settle();
					};

					this._followed.set(key, (remote) => {
						heard = true;
						if (remote.status === "done") return end(resolve);
						if (remote.status === "cancelled") return end(() => reject(new OperationCancelled()));
						if (remote.status === "error") return end(() => reject(new RemoteFailure(remote.error)));
						operation.setStatus(remote.status);
						if (remote.progress) operation.report(remote.progress);
					});
				});
			} catch (error) {
				await onFailure?.(error instanceof OperationCancelled ? "cancelled" : "error");
				throw error;
			}
		});
		this._mirrored.add(local.id);
	}

	private async _tell(signal?: AbortSignal): Promise<void> {
		for await (const event of this._registry.watch(signal)) {
			if (event.type !== "update" || !this._kinds.includes(event.operation.kind)) continue;
			const { id, status } = event.operation;
			if (!this._mirrored.has(id)) this._channel.postMessage(event.operation);
			else if (isSettled(status)) this._mirrored.delete(id);
		}
	}
}
