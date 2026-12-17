import { useRouter } from "@core/Api/useRouter";
import catalogSubject from "@core/Operations/catalogSubject";
import { isSettled, type OperationState } from "@core/Operations/Operation";
import AppBusy from "@core-ui/AppBusy";
import Workspace from "@core-ui/ContextServices/Workspace";
import useOperation, { useOperationsStore } from "@core-ui/Operations/useOperation";
import { extractCatalogName } from "@core-ui/utils/extractCatalogName";
import type DefaultError from "@ext/errorHandlers/logic/DefaultError";
import type { RemoteProgress, RemoteProgressPercentage } from "@ext/git/core/GitCommands/model/GitCommandsModel";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

type CloneOperation = OperationState<RemoteProgress>;

const getPercent = (progress: RemoteProgress, firstReceived: number) => {
	if (!progress?.data) return null;
	if (progress?.type === "finish") return null;
	if (progress.type === "chunkedTransfer") {
		if (progress.data.transfer.type === "indexingDeltas") {
			return Math.round((progress.data.transfer.data.indexed / progress.data.transfer.data.total) * 100);
		}

		if (progress.data.transfer.type === "receivingObjects") {
			const received = progress.data.transfer.data.received;
			const total = progress.data.transfer.data.total;
			return Math.round(((received * 1.1 - firstReceived) / (total - firstReceived)) * 100);
		}
	}
	if (progress.type === "checkout") {
		return Math.round((progress.data.checkouted / progress.data.total) * 100);
	}
	if (progress.type === "lfs") {
		return Math.round((progress.data.bytesHandled / progress.data.totalBytes) * 100);
	}
};

/** What the clone and the recovery of a catalog are found by; the application names them with `cloneSubject`. */
export const watchedCloneSubject = (workspacePath: string, catalogName: string): string =>
	catalogSubject(workspacePath, extractCatalogName(catalogName));

/** The clone as the card draws it: its status until git reports an event of its own, then the event. */
const describeClone = (operation: CloneOperation): RemoteProgress => {
	const { status, progress, cancellable } = operation;
	if (status === "error") return { type: "error", data: { error: operation.error as unknown as DefaultError } };
	if (isSettled(status)) return { type: "finish", data: { isCancelled: status === "cancelled" } };
	if (status === "queued") return { type: "queue", data: {}, cancellable };
	return { ...(progress ?? { type: "started", data: {} }), cancellable };
};

const useRemoteProgress = (
	catalogName: string,
	redirectOnClone: string,
	cloneCancelDisabled: boolean,
	setIsCancel: (isCancel: boolean) => void,
	onDone?: () => void,
) => {
	const router = useRouter();
	const store = useOperationsStore();
	const [error, setError] = useState<DefaultError>(null);
	const [isCloning, setIsCloning] = useState<boolean>(false);
	const [firstReceived, setFirstReceived] = useState(0);
	const [ended, setEnded] = useState<CloneOperation>(null);
	const redirectedOperationId = useRef<string | null>(null);

	const workspacePath = Workspace.current()?.path;
	const subject = isCloning ? watchedCloneSubject(workspacePath, catalogName) : null;
	const clone = useOperation("clone", subject) as CloneOperation | null;
	const recover = useOperation("recover", subject) as CloneOperation | null;
	const watched = [clone, recover].find((operation) => operation && !isSettled(operation.status)) ?? clone ?? recover;
	const operation = watched ?? ended;

	useEffect(() => {
		if (!subject) return;
		let active = true;
		let refreshing = false;
		const reconcile = () => {
			if (refreshing || !store.hasSnapshot || store.find("clone", subject) || store.find("recover", subject))
				return;
			// The SSR card may outlive a clone whose outcome was already forgotten before this window subscribed.
			refreshing = true;
			void refreshPage().then(() => {
				if (active && !store.find("clone", subject) && !store.find("recover", subject)) setIsCloning(false);
			});
		};
		const leave = store.subscribe(reconcile);
		reconcile();
		return () => {
			active = false;
			leave();
		};
	}, [store, subject]);

	const progress = useMemo<RemoteProgressPercentage>(() => {
		if (!operation) return null;
		const event = describeClone(operation);
		return { ...event, percentage: getPercent(event, firstReceived) };
	}, [operation, firstReceived]);

	useEffect(() => {
		if (!isCloning) return;
		const hold = AppBusy.hold("clone");
		return () => hold.release();
	}, [isCloning]);

	useEffect(() => {
		// A clone the network dropped starts over: its count of objects received starts from zero again.
		if (watched?.progress?.type === "waiting-server" && firstReceived) return setFirstReceived(0);
		const transfer = watched?.progress?.type === "chunkedTransfer" ? watched.progress.data.transfer : null;
		if (transfer?.type === "receivingObjects" && !firstReceived) setFirstReceived(transfer.data.received);
	}, [watched, firstReceived]);

	useEffect(() => {
		if (!isCloning || !watched || !isSettled(watched.status)) return;
		setIsCloning(false);
		setEnded(watched);
		if (watched.status === "error") return setError(watched.error as unknown as DefaultError);

		const isCancelled = watched.status === "cancelled";
		if (cloneCancelDisabled && isCancelled) setIsCancel(true);
		if (redirectOnClone && !isCancelled) {
			// Navigation can rerun the effect before the clone state update is committed.
			if (redirectedOperationId.current === watched.id) return;
			redirectedOperationId.current = watched.id;
			void router.pushPath(redirectOnClone);
		} else void refreshPage();
		onDone?.();
	}, [isCloning, watched, cloneCancelDisabled, redirectOnClone, setIsCancel, onDone, router]);

	const start = useCallback(() => {
		setEnded(null);
		setIsCloning(true);
		setFirstReceived(0);
		setError(null);
	}, []);

	// A finish kept past the clone would block the auto-start of the next clone on this card.
	const clear = useCallback(() => {
		setEnded(null);
		setError(null);
	}, []);

	return { progress, error, isCloning, start, clear, operationId: operation?.id };
};

export default useRemoteProgress;
