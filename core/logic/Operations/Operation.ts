import type { SerializedError } from "@ext/errorHandlers/logic/serializeError";

export type OperationKind = "publish" | "clone" | "recover";
export type OperationStatus = "queued" | "running" | "done" | "error" | "cancelled";

export interface OperationState<P = unknown> {
	id: string;
	kind: OperationKind;
	subject: string;
	status: OperationStatus;
	progress: P | null;
	seq: number;
	cancellable: boolean;
	error: SerializedError | null;
}

export interface OperationDescriptor {
	kind: OperationKind;
	subject: string;
	cancellable?: boolean;
	/** For a detached operation whose end nothing else tells: the final state stays, whatever it is. */
	keepOutcome?: boolean;
}

/** Thrown by a work that was stopped by something other than `cancel`: the operation ends as cancelled. */
export class OperationCancelled extends Error {}

export interface OperationHandle<P> {
	readonly id: string;
	readonly signal: AbortSignal;
	report(progress: P): void;
	setStatus(status: "queued" | "running"): void;
	setCancellable(value: boolean): void;
}

export type OperationEvent =
	| { type: "snapshot"; operations: OperationState[] }
	| { type: "update"; operation: OperationState };

export type OperationSettledListener = (operation: OperationState) => void;

export const isSettled = (status: OperationStatus): boolean =>
	status === "done" || status === "error" || status === "cancelled";
