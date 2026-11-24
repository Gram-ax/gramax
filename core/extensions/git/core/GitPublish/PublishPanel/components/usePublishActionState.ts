import FetchService from "@core-ui/ApiServices/FetchService";
import { useGetApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import type { PublishProgressDescription } from "@ext/git/core/GitPublish/logic/describePublishProgress";
import type { UsePublishProgress } from "@ext/git/core/GitPublish/usePublishProgress";
import { useCallback, useEffect, useRef, useState } from "react";

export type PublishActionPhase = "idle" | "publishing" | "cancelled" | "completed";

export const CANCELLED_HOLD_MS = 2500;
export const PUBLISH_COMPLETED_HOLD_MS = 1000;

const rememberTransfer = (
	remembered: PublishProgressDescription | null,
	progress: PublishProgressDescription,
): PublishProgressDescription => ({
	...progress,
	speed: progress.speed || remembered?.speed || "",
	transferred: progress.transferred || remembered?.transferred || "",
	total: progress.total || remembered?.total || "",
});

const useRememberedProgress = (progress: PublishProgressDescription | null, isActive: boolean) => {
	const remembered = useRef<PublishProgressDescription | null>(null);
	const wasActive = useRef(false);

	if (isActive && !wasActive.current) remembered.current = null;
	wasActive.current = isActive;
	if (progress) remembered.current = rememberTransfer(remembered.current, progress);

	return remembered;
};

type UsePublishActionStateProps = {
	isPublishing: boolean;
	publish: UsePublishProgress;
};

export const usePublishActionState = ({ isPublishing, publish }: UsePublishActionStateProps) => {
	const getApiUrlCreator = useGetApiUrlCreator();
	const [isCancelled, setIsCancelled] = useState(false);
	const [isCompleted, setIsCompleted] = useState(false);
	const [isCancelling, setIsCancelling] = useState(false);
	const [suppressPublishing, setSuppressPublishing] = useState(false);
	const [cancelledProgress, setCancelledProgress] = useState<PublishProgressDescription | null>(null);
	const isActive = !suppressPublishing && (isPublishing || publish.isRunning);
	const lastProgress = useRememberedProgress(publish.progress, isActive);

	const showCancelled = useCallback(() => {
		setCancelledProgress(lastProgress.current);
		setIsCancelling(false);
		setIsCancelled(true);
		setSuppressPublishing(true);
	}, [lastProgress]);

	useEffect(() => {
		if (publish.status === "cancelled") showCancelled();
	}, [publish.status, showCancelled]);

	useEffect(() => {
		if (publish.status === "done") setIsCompleted(true);
		if (publish.status === "done" || publish.status === "error") setIsCancelling(false);
	}, [publish.status]);

	useEffect(() => {
		if (isPublishing || publish.isRunning) return;
		setIsCancelling(false);
		if (suppressPublishing) setSuppressPublishing(false);
	}, [isPublishing, publish.isRunning, suppressPublishing]);

	useEffect(() => {
		if (!isCancelled) return;

		const timer = setTimeout(() => {
			setIsCancelled(false);
			setCancelledProgress(null);
		}, CANCELLED_HOLD_MS);

		return () => clearTimeout(timer);
	}, [isCancelled]);

	useEffect(() => {
		if (!isCompleted || isPublishing) return;

		const timer = setTimeout(() => setIsCompleted(false), PUBLISH_COMPLETED_HOLD_MS);
		return () => clearTimeout(timer);
	}, [isCompleted, isPublishing]);

	const cancel = useCallback(async () => {
		const apiUrlCreator = getApiUrlCreator();
		if (!publish.operationId || !publish.cancellable || isCancelling) return;

		setIsCancelling(true);
		try {
			const response = await FetchService.fetch<boolean>(
				apiUrlCreator.getOperationCancelUrl(publish.operationId),
			);
			if (!response.ok || !(await response.json())) setIsCancelling(false);
		} catch {
			setIsCancelling(false);
		}
	}, [publish.operationId, publish.cancellable, isCancelling, getApiUrlCreator]);

	const phase: PublishActionPhase = isCancelled
		? "cancelled"
		: isCompleted
			? "completed"
			: isActive
				? "publishing"
				: "idle";

	return {
		phase,
		displayProgress: isCancelled
			? cancelledProgress
			: publish.progress || phase === "completed"
				? lastProgress.current
				: null,
		isCancelling,
		isContextVisible: phase === "publishing" || phase === "completed",
		cancel,
	};
};
