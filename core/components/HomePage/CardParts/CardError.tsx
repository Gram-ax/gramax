import FetchService from "@core-ui/ApiServices/FetchService";
import { useApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import ErrorConfirmService from "@ext/errorHandlers/client/ErrorConfirmService";
import type DefaultError from "@ext/errorHandlers/logic/DefaultError";
import t from "@ext/localization/locale/translate";
import type { CatalogLink } from "@ext/navigation/NavigationLinks";
import { ProgressIconButton } from "@ui-kit/Button";
import type { MouseEvent, ReactNode } from "react";

/** The card shows the failure and keeps it; only the cross drops the failed clone. */
export const useCardError = (link: CatalogLink, error: DefaultError) => {
	const apiUrlCreator = useApiUrlCreator();
	const showError = () => ErrorConfirmService.notify(error);
	const remove = async () => {
		await FetchService.fetch(apiUrlCreator.getRemoveCloneCatalogUrl(link.name));
		await refreshPage();
	};

	return { showError, remove };
};

export type CardErrorProps = {
	onRemove?: () => void;
	/** The retry control, shown before the cross. */
	retry?: ReactNode;
};

const CardError = ({ onRemove, retry }: CardErrorProps) => (
	<div className="flex flex-row gap-2 text-status-error w-full">
		<span style={{ fontSize: "11px" }}>{t("git.clone.error.title")}</span>
		<div className="ml-auto flex flex-row items-center gap-2">
			{retry}
			{onRemove && (
				<ProgressIconButton
					aria-label={t("cancel")}
					icon="x"
					onClick={(event: MouseEvent) => {
						// The card runs the same handler on its own click: the icon must not reach it a second time.
						event.stopPropagation();
						onRemove();
					}}
					size="sm"
				/>
			)}
		</div>
	</div>
);

export default CardError;
