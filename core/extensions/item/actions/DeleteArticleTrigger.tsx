import type { MovedFile } from "@core/Resource/itemFiles";
import MimeTypes from "@core-ui/ApiServices/Types/MimeTypes";
import { useApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import { refreshPage } from "@core-ui/utils/initGlobalFuncs";
import { getItemLinkChildrenRecursively } from "@ext/item/logic/getItemLinkChildrenRecursively";
import { itemDeleteConfirm } from "@ext/item/logic/itemDeleteConfirm";
import t from "@ext/localization/locale/translate";
import { toast } from "@ui-kit/Toast";
import { useRouter } from "../../../logic/Api/useRouter";
import FetchService from "../../../ui-logic/ApiServices/FetchService";
import { useCatalogPropsStore } from "../../../ui-logic/stores/CatalogPropsStore/CatalogPropsStore.provider";
import ErrorConfirmService from "../../errorHandlers/client/ErrorConfirmService";
import { shouldShowActionWarning } from "../../localization/actions/OtherLanguagesPresentWarning";
import NavigationEvents from "../../navigation/NavigationEvents";
import type { CategoryLink, ItemLink } from "../../navigation/NavigationLinks";
import DeleteItem from "./DeleteItem";
import UnreadableFilesNote from "./UnreadableFilesNote";

const reportMovedFiles = (movedFiles: MovedFile[]) => {
	if (!movedFiles.length) return;
	const lines = movedFiles.map((file) =>
		t("article.actions.delete.file-moved").replace("{{name}}", file.name).replace("{{article}}", file.article),
	);
	toast(lines.length === 1 ? lines[0] : t("article.actions.delete.files-moved"), {
		status: "info",
		icon: "file-symlink",
		description: lines.length === 1 ? undefined : lines.join("\n"),
		size: "lg",
		focus: "medium",
	});
};

export const useRemoveItems = () => {
	const apiUrlCreator = useApiUrlCreator();
	const router = useRouter();

	return async (itemLinks: ItemLink[]): Promise<boolean> => {
		if (itemLinks.length === 0) return false;

		ErrorConfirmService.stop();
		const res = await FetchService.fetch<{ redirectPath: string | null; movedFiles: MovedFile[] }>(
			apiUrlCreator.removeItems(),
			JSON.stringify({ articlePaths: itemLinks.map((item) => item.ref.path) }),
			MimeTypes.json,
		).finally(() => ErrorConfirmService.start());
		if (!res.ok) return false;
		const { redirectPath, movedFiles } = await res.json();
		reportMovedFiles(movedFiles);

		const mutable = { preventGoto: false };
		await NavigationEvents.emit("item-delete", { path: itemLinks[0].pathname, mutable });
		if (mutable.preventGoto) return true;

		// The server names a redirect only when the removal takes the open article with it; going there straight away
		// keeps "article not found" from being drawn while the page is re-read.
		if (redirectPath) await router.pushPath(redirectPath);
		else await refreshPage();
		return true;
	};
};

export const useDeleteItem = (itemLink: ItemLink) => {
	const supportedLanguagesLength = useCatalogPropsStore((state) => state.data?.supportedLanguages?.length);
	const removeItems = useRemoveItems();

	const confirmation = () => {
		const count = getItemLinkChildrenRecursively(itemLink as CategoryLink).length;
		return itemDeleteConfirm(
			itemLink.title,
			count,
			shouldShowActionWarning(supportedLanguagesLength),
			<UnreadableFilesNote articlePath={itemLink.ref.path} />,
		);
	};

	const remove = () => removeItems([itemLink]);

	return { confirmation, remove };
};

export const DeleteItemTrigger = ({ itemLink }: { itemLink: ItemLink }) => {
	const { confirmation, remove } = useDeleteItem(itemLink);
	return <DeleteItem confirm={confirmation} onConfirm={remove} />;
};
