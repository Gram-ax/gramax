import GitIndexService from "@core-ui/ContextServices/GitIndexService";
import { type CallApi, RequestStatus, useApi } from "@core-ui/hooks/useApi";
import SyncService from "@ext/git/actions/Sync/logic/SyncService";
import {
	type PublishArticleConflict,
	PublishHealthcheckCode,
	type PublishHealthcheckResult,
} from "@ext/git/core/GitPublish/PublishHealthcheck";
import { PUBLISH_PANEL_ID } from "@ext/git/core/GitPublish/PublishPanel/constants";
import { useFloatingPanelStore } from "@ui-kit/FloatingPanel";
import { useCallback, useEffect, useReducer, useRef } from "react";

export type PublishHealth = {
	status: RequestStatus;
	healthcheckPending: boolean;
	isProtectedBranch: boolean;
	hasGitConflicts: boolean;
	hasArticleConflicts: boolean;
	canPublishAround: boolean;
	conflicts: PublishArticleConflict[];
	recheck: CallApi<PublishHealthcheckResult | undefined>;
	/** False when the panel that requested publication has unmounted. */
	waitForCurrentCheck: () => Promise<boolean>;
};

type CheckBatch = {
	queued: boolean;
	running: boolean;
	result?: PublishHealthcheckResult;
	promise: Promise<PublishHealthcheckResult | undefined>;
	resolve: (result: PublishHealthcheckResult | undefined) => void;
	reject: (error: unknown) => void;
};

const usePublishHealthQueue = (call: CallApi<PublishHealthcheckResult>, status: RequestStatus) => {
	const callRef = useRef(call);
	callRef.current = call;
	const batchRef = useRef<CheckBatch | null>(null);
	const mountedRef = useRef(true);
	const [revision, wake] = useReducer((value: number) => value + 1, 0);

	const finish = useCallback((batch: CheckBatch) => {
		if (batchRef.current === batch) batchRef.current = null;
		batch.resolve(batch.result);
		if (mountedRef.current) wake();
	}, []);

	useEffect(() => {
		mountedRef.current = true;
		return () => {
			mountedRef.current = false;
			const batch = batchRef.current;
			if (!batch) return;
			batch.queued = false;
			if (!batch.running) finish(batch);
		};
	}, [finish]);

	const recheck = useCallback(() => {
		if (!mountedRef.current) return Promise.resolve(undefined);
		let batch = batchRef.current;
		if (!batch) {
			let resolve: CheckBatch["resolve"];
			let reject: CheckBatch["reject"];
			const promise = new Promise<PublishHealthcheckResult | undefined>((done, fail) => {
				resolve = done;
				reject = fail;
			});
			batch = { queued: true, running: false, promise, resolve: resolve!, reject: reject! };
			batchRef.current = batch;
		}
		batch.queued = true;
		wake();
		return batch.promise;
	}, []);

	// useApi updates its request guard during React's render. A trailing check starts only after
	// that render has observed the previous response, rather than directly from the request promise.
	// biome-ignore lint/correctness/useExhaustiveDependencies: revision wakes the queue when requests arrive or settle
	useEffect(() => {
		const batch = batchRef.current;
		if (!batch || batch.running || status === RequestStatus.Loading) return;
		if (!batch.queued) {
			finish(batch);
			return;
		}
		batch.queued = false;
		batch.running = true;
		void Promise.resolve()
			.then(() => (mountedRef.current ? callRef.current() : undefined))
			.then(
				(result) => {
					batch.result = result;
					batch.running = false;
					if (mountedRef.current) wake();
					else finish(batch);
				},
				(error: unknown) => {
					if (batchRef.current === batch) batchRef.current = null;
					batch.reject(error);
					if (mountedRef.current) wake();
				},
			);
	}, [finish, revision, status]);

	const waitForCurrentCheck = useCallback(async () => {
		// Publish waits for the fetch to finish. The healthcheck reports its own failures.
		await batchRef.current?.promise.catch(() => undefined);
		return mountedRef.current;
	}, []);

	return { recheck, waitForCurrentCheck, status: batchRef.current ? RequestStatus.Loading : status };
};

const EMPTY_CONFLICTS: PublishArticleConflict[] = [];

const usePublishHealth = (canPush: boolean): PublishHealth => {
	const {
		data,
		status: requestStatus,
		call,
	} = useApi<PublishHealthcheckResult>({
		url: (api) => api.getStoragePublishHealthcheckUrl(),
	});
	const { recheck, status, waitForCurrentCheck } = usePublishHealthQueue(call, requestStatus);

	const conflictShownRef = useRef(false);
	conflictShownRef.current = data?.code === PublishHealthcheckCode.HasGitConflicts;

	// The panel keeps its content mounted after it closes, so a check on mount ran on the first open
	// only: a conflict a colleague pushed while the panel was closed never showed on reopening it.
	const isOpen = useFloatingPanelStore((state) => state.panels[PUBLISH_PANEL_ID]?.isOpen ?? false);
	useEffect(() => {
		if (isOpen) void recheck();
	}, [isOpen, recheck]);

	// The mount-time check above already covers a panel that opens with storage already connected;
	// this is only for storage connecting while the panel stays open, so it must skip that first run.
	const wasCanPushRef = useRef(canPush);
	useEffect(() => {
		if (canPush && !wasCanPushRef.current) void recheck();
		wasCanPushRef.current = canPush;
	}, [canPush, recheck]);

	// A conflict decided in the article, in its properties or in a file beside it never reaches
	// SyncService, and each of them ends in a fresh index read: that is the one signal every way out of
	// a conflict shares. Only while the panel is open — the check asks the remote.
	useEffect(() => {
		if (!isOpen) return;
		const token = GitIndexService.events.on("index-changed", () => void recheck());
		return () => GitIndexService.events.off(token);
	}, [isOpen, recheck]);

	useEffect(() => {
		// A conflict is settled outside this panel — resolved or aborted in the merge window, or gone by
		// the time the footer's sync runs — and only the healthcheck knows the outcome: without asking
		// again the footer keeps the button it had.
		const ask = () => void recheck();
		const resolved = SyncService.events.on("conflict-resolved", ask);
		const aborted = SyncService.events.on("conflict-aborted", ask);
		// A sync that runs into the conflict ends with "finish" too, while the merge window is open and
		// the merge half done — asked then, the healthcheck answers "ok". Only a clean sync settles it.
		const finished = SyncService.events.on("finish", ({ syncData }) => {
			if (syncData.mergeData.ok && conflictShownRef.current) ask();
		});
		return () => {
			SyncService.events.off(resolved);
			SyncService.events.off(aborted);
			SyncService.events.off(finished);
		};
	}, [recheck]);

	// Pending only until the first answer: a re-check keeps the footer on the last one instead of
	// flashing a disabled «Publish» over a standing conflict on every open.
	const healthcheckPending = status === RequestStatus.Init || (status === RequestStatus.Loading && !data);

	return {
		status,
		conflicts: data?.conflicts ?? EMPTY_CONFLICTS,
		hasArticleConflicts: !healthcheckPending && data?.code === PublishHealthcheckCode.HasUnresolvedArticleConflicts,
		canPublishAround: !healthcheckPending && !!data?.canPublishAround,
		hasGitConflicts: !healthcheckPending && data?.code === PublishHealthcheckCode.HasGitConflicts,
		healthcheckPending,
		isProtectedBranch: !healthcheckPending && data?.code === PublishHealthcheckCode.ProtectedBranch,
		recheck,
		waitForCurrentCheck,
	};
};

export default usePublishHealth;
