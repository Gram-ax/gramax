import { isSettled, type OperationSettledListener } from "@core/Operations/Operation";
import type OperationsStore from "@core-ui/Operations/OperationsStore";

type WatchedCatalog = {
	subject: string;
	/** Whether a publish of this window is out for the catalog right now. */
	isPublishedHere: () => boolean;
};

/**
 * Tells how a publish found going after the window was reloaded has ended: no command of this window
 * answers for it. A publish this window started is told apart when it shows up, while its command is
 * still out — by the time it ends the command may have answered already.
 */
const watchRevivedPublish = (
	store: OperationsStore,
	{ subject, isPublishedHere }: WatchedCatalog,
	onSettled: OperationSettledListener,
): (() => void) => {
	let seen: { id: string; revived: boolean } | null = null;

	const look = () => {
		const operation = store.find("publish", subject);
		if (!operation || isSettled(operation.status) || operation.id === seen?.id) return;
		seen = { id: operation.id, revived: !isPublishedHere() };
	};

	const stopLooking = store.subscribe(look);
	const stopListening = store.onSettled("publish", subject, (operation) => {
		if (seen?.id === operation.id && seen.revived) onSettled(operation);
	});
	look();

	return () => {
		stopLooking();
		stopListening();
	};
};

export default watchRevivedPublish;
