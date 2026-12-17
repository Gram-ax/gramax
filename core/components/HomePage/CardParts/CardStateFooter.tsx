import CardBroken from "@components/HomePage/CardParts/CardBroken";
import CardError from "@components/HomePage/CardParts/CardError";
import CardNotLoaded from "@components/HomePage/CardParts/CardNotLoaded";
import CardUnpublished from "@components/HomePage/CardParts/CardUnpublished";
import CardCloneProgress from "@components/HomePage/CardParts/CloneProgress";
import CloneRetryButton from "@components/HomePage/CardParts/CloneRetryButton";
import type { CardState } from "@components/HomePage/CardParts/getCardState";
import CatalogFetchNotification from "@ext/git/actions/Fetch/CatalogFetchNotification";
import type { RemoteProgressPercentage } from "@ext/git/core/GitCommands/model/GitCommandsModel";
import type { CatalogLink } from "@ext/navigation/NavigationLinks";
import { ProgressBlockTemplate } from "@ui-kit/Progress";

export interface CardStateFooterProps {
	state: CardState;
	link: CatalogLink;
	progress: RemoteProgressPercentage | null;
	/** The clone the cross cancels. */
	operationId?: string;
	isCancel: boolean;
	setIsCancel: (isCancel: boolean) => void;
	onCloneClick?: () => void;
	/** Whether the user may cancel the clone, drop its failure or remove the catalog; the server refuses the others. */
	canManageClone: boolean;
	onRemoveFailedClone: () => void;
	onRetryStarted: () => void;
}

const CardStateFooter = ({
	state,
	link,
	progress,
	operationId,
	isCancel,
	setIsCancel,
	onCloneClick,
	canManageClone,
	onRemoveFailedClone,
	onRetryStarted,
}: CardStateFooterProps) => {
	switch (state) {
		case "ready":
		case "broken":
			return <CatalogFetchNotification catalogLink={link} />;
		case "unpublished":
			return <CardUnpublished />;
		case "not-loaded":
			return onCloneClick ? <CardNotLoaded onClone={onCloneClick} /> : null;
		case "opening":
			return (
				<div className="w-full -mb-1">
					<ProgressBlockTemplate data-qa="loader" indeterminate size="sm" />
				</div>
			);
		case "cloning":
		case "space-cloning":
			return (
				<CardCloneProgress
					canCancel={canManageClone}
					isCancel={isCancel}
					operationId={operationId}
					progress={progress}
					setIsCancel={setIsCancel}
				/>
			);
		case "clone-failed":
			return canManageClone ? <CardBroken link={link} /> : <CardError />;
		case "clone-error":
			return (
				<CardError
					onRemove={canManageClone ? onRemoveFailedClone : undefined}
					retry={<CloneRetryButton link={link} onStarted={onRetryStarted} />}
				/>
			);
		default: {
			const unknown: never = state;
			return unknown;
		}
	}
};

export default CardStateFooter;
