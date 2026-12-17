import DeleteItem from "@ext/item/actions/DeleteItem";
import { useDeleteSelection } from "@ext/navigation/catalog/SidebarNavigation/hooks/useDeleteSelection";
import { DisabledReason } from "@ui-kit/Tooltip";

/** The menu of a selected row: one item that deletes the whole selection, with the number it takes. */
export const SelectionDeleteMenuItem = () => {
	const selection = useDeleteSelection();
	return (
		<DisabledReason reason={selection.disabledReason}>
			<DeleteItem
				confirm={selection.confirmation}
				count={selection.countToDelete()}
				onConfirm={selection.remove}
			/>
		</DisabledReason>
	);
};
