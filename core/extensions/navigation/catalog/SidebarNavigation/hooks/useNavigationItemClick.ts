import IsMacService from "@core-ui/ContextServices/IsMac";
import useHandleItemClick from "@core-ui/hooks/useHandleItemClick";
import { isInDropdown } from "@ui-kit/Dropdown";
import { type MouseEvent, useCallback } from "react";
import { useNavigationTreeStoreApi } from "../store/navigationTreeStore";

interface NavigationItemClickParams {
	id: string;
	itemPath: string;
	isSelected: boolean;
	isGroup?: boolean;
	onSelect: () => void;
}

const isOwnedByControl = (e: MouseEvent<HTMLElement>) =>
	isInDropdown(e) || !!(e.target as HTMLElement).closest("[data-collapsible-trigger]");

export const useNavigationItemClick = ({ id, itemPath, isSelected, isGroup, onSelect }: NavigationItemClickParams) => {
	const toggleKey = IsMacService.value ? "metaKey" : "ctrlKey";
	const storeApi = useNavigationTreeStoreApi();
	const handleItemClick = useHandleItemClick({
		itemPath,
		toggleFunction: onSelect,
		isCurrentLink: isSelected,
	});

	const onClickCapture = useCallback(
		(e: React.MouseEvent) => {
			if (isOwnedByControl(e as MouseEvent<HTMLElement>)) return;

			const { isMultiSelectEnabled, toggleMultiSelected, extendMultiSelected } = storeApi.getState();
			if (!isMultiSelectEnabled || !(e[toggleKey] || e.shiftKey)) return;

			e.preventDefault();
			e.stopPropagation();
			if (e.shiftKey) extendMultiSelected(id);
			else toggleMultiSelected(id);
		},
		[id, toggleKey, storeApi],
	);

	const onClick = useCallback(
		(e: React.MouseEvent) => {
			if (isOwnedByControl(e as MouseEvent<HTMLElement>)) {
				e.preventDefault();
				e.stopPropagation();
				return;
			}

			storeApi.getState().clearMultiSelected();

			if (isGroup) {
				e.preventDefault();
				onSelect();
				return;
			}

			handleItemClick(e);
		},
		[handleItemClick, isGroup, onSelect, storeApi],
	);

	return { onClick, onClickCapture };
};

export { isOwnedByControl };
