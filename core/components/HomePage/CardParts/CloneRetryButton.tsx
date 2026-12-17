import useCloneRetry from "@components/HomePage/CardParts/useCloneRetry";
import t from "@ext/localization/locale/translate";
import type { CatalogLink } from "@ext/navigation/NavigationLinks";
import { ProgressRetryIconButton } from "@ui-kit/Button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@ui-kit/Tooltip";
import type { MouseEvent } from "react";

export type CloneRetryButtonProps = {
	link: CatalogLink;
	/** The retry has a clone running: the card stopped following the failed one and must follow this one. */
	onStarted: () => void;
};

const CloneRetryButton = ({ link, onStarted }: CloneRetryButtonProps) => {
	const { canRetry, retry } = useCloneRetry(link, onStarted);
	if (!canRetry) return null;

	return (
		<Tooltip>
			<TooltipTrigger asChild>
				<span className="flex">
					<ProgressRetryIconButton
						aria-label={t("git.clone.error.retry")}
						data-qa="clone-retry"
						onClick={(event: MouseEvent) => {
							// A click on the failed card drops the clone: the retry must not reach it.
							event.stopPropagation();
							event.preventDefault();
							retry();
						}}
						size="sm"
					/>
				</span>
			</TooltipTrigger>
			<TooltipContent>{t("git.clone.error.retry")}</TooltipContent>
		</Tooltip>
	);
};

export default CloneRetryButton;
