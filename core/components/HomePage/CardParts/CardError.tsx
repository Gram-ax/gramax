import FetchService from "@core-ui/ApiServices/FetchService";
import { useApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import ErrorConfirmService from "@ext/errorHandlers/client/ErrorConfirmService";
import type DefaultError from "@ext/errorHandlers/logic/DefaultError";
import t from "@ext/localization/locale/translate";
import type { CatalogLink } from "@ext/navigation/NavigationLinks";
import { ProgressIconButton } from "@ui-kit/Button";
import type { MouseEvent } from "react";

export const useCardError = (link: CatalogLink, error: DefaultError) => {
	const apiUrlCreator = useApiUrlCreator();
	const onClick = async () => {
		ErrorConfirmService.notify(error);
		await FetchService.fetch(apiUrlCreator.getRemoveCloneCatalogUrl(link.name));
		ErrorConfirmService.onModalClose = async () => {
			await refreshPage();
		};
	};

	return { onClick };
};

const CardError = ({ onRemove }: { onRemove?: () => void }) => (
	<div className="flex flex-row gap-2 text-status-error w-full">
		<span style={{ fontSize: "11px" }}>{t("git.clone.error.title")}</span>
		{onRemove && (
			<ProgressIconButton
				className="ml-auto text-status-error hover:text-status-error-hover"
				icon="circle-x"
				onClick={(event: MouseEvent) => {
					// The card runs the same handler on its own click: the icon must not reach it a second time.
					event.stopPropagation();
					onRemove();
				}}
				size="sm"
			/>
		)}
	</div>
);

export default CardError;
