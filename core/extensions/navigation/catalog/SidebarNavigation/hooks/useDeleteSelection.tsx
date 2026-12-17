import { useCatalogPropsStore } from "@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider";
import { useRemoveItems } from "@ext/item/actions/DeleteArticleTrigger";
import UnreadableFilesNote from "@ext/item/actions/UnreadableFilesNote";
import { itemsDeleteConfirm } from "@ext/item/logic/itemDeleteConfirm";
import { shouldShowActionWarning } from "@ext/localization/actions/OtherLanguagesPresentWarning";
import t from "@ext/localization/locale/translate";
import type { ItemLink } from "@ext/navigation/NavigationLinks";
import { useRef } from "react";
import {
	isInMultiSelection,
	isReadOnlyGroup,
	selectionToDelete,
	useNavigationTreeStore,
	useNavigationTreeStoreApi,
} from "../store/navigationTreeStore";
import { getTreeId } from "../utils/getTreeId";
import { treeOrder } from "../utils/treeWalk";

/** Whether the row is one of two or more selected rows: its actions then act on the whole selection. */
export const useIsInSelection = (itemLink: ItemLink | undefined) =>
	useNavigationTreeStore((s) => !!itemLink && isInMultiSelection(s, getTreeId(itemLink)));

/**
 * Deletes the selection, with the same confirmation wherever it starts from. Used only by the actions of a selected
 * row while they are shown: `useRemoveItems` follows the address, and every row of the tree would re-render with it.
 */
export const useDeleteSelection = () => {
	const storeApi = useNavigationTreeStoreApi();
	const hasReadOnlyGroup = useNavigationTreeStore((s) =>
		[...s.multiSelectedIds].some((id) => isReadOnlyGroup(s, id)),
	);
	const isMultilingual = useCatalogPropsStore((s) => shouldShowActionWarning(s.data?.supportedLanguages?.length));
	const removeItems = useRemoveItems();
	// What the confirmation listed: a selection changed while it is open must not change what is deleted.
	const confirmed = useRef<ItemLink[]>([]);

	/** Every article the deletion removes, the nested ones included; read when asked, not on every store change. */
	const countToDelete = () => {
		const state = storeApi.getState();
		return treeOrder(selectionToDelete(state).map(getTreeId), state.childrenMap).length;
	};

	const confirmation = () => {
		confirmed.current = selectionToDelete(storeApi.getState());
		// As for a single article: say which files could not be checked before they go with the articles.
		const notes = confirmed.current.map((item) => (
			<UnreadableFilesNote articlePath={item.ref.path} key={item.ref.path} />
		));
		return itemsDeleteConfirm(confirmed.current.length, countToDelete(), isMultilingual, notes);
	};

	const remove = async () => {
		if (await removeItems(confirmed.current)) storeApi.getState().clearMultiSelected();
	};

	return {
		countToDelete,
		disabledReason: hasReadOnlyGroup ? t("article.actions.delete.selection.read-only") : undefined,
		confirmation,
		remove,
	};
};
