import catalogSubject from "@core/Operations/catalogSubject";
import { isSettled, type OperationState, type OperationStatus } from "@core/Operations/Operation";
import Workspace from "@core-ui/ContextServices/Workspace";
import useOperation, { useOperationsStore } from "@core-ui/Operations/useOperation";
import describePublishProgress, {
	type PublishProgressDescription,
} from "@ext/git/core/GitPublish/logic/describePublishProgress";
import type { PublishProgress } from "@ext/git/core/GitPublish/logic/PublishProgress";
import { useEffect, useMemo, useState } from "react";

export type UsePublishProgress = {
	/** A publish of the catalog is going, whichever window started it. */
	isRunning: boolean;
	/** `null` until the push reports its first stage, and again once the publish is over. */
	progress: PublishProgressDescription | null;
	operationId: string | null;
	status: OperationStatus | null;
	cancellable: boolean;
};

const usePublishProgress = (catalogName: string): UsePublishProgress => {
	const workspacePath = Workspace.current()?.path;
	const subject = catalogSubject(workspacePath, catalogName);
	const store = useOperationsStore();
	const operation = useOperation("publish", subject) as OperationState<PublishProgress> | null;
	const [lastSettlement, setLastSettlement] = useState<{
		subject: string;
		operation: OperationState<PublishProgress>;
	} | null>(null);

	useEffect(
		() =>
			store.onSettled("publish", subject, (settled) => {
				setLastSettlement({ subject, operation: settled as OperationState<PublishProgress> });
			}),
		[store, subject],
	);

	const settled = lastSettlement?.subject === subject ? lastSettlement.operation : null;
	const displayedOperation = operation ?? settled;

	const isRunning = !!operation && !isSettled(operation.status);
	const event = isRunning ? operation.progress : null;
	const progress = useMemo(() => (event ? describePublishProgress(event) : null), [event]);

	return {
		isRunning,
		progress,
		operationId: displayedOperation?.id ?? null,
		status: displayedOperation?.status ?? null,
		cancellable: displayedOperation?.cancellable ?? false,
	};
};

export default usePublishProgress;
