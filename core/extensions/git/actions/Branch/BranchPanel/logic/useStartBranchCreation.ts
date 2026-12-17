import { usePanelToggle } from "@ui-kit/FloatingPanel";
import { useCallback } from "react";
import { BRANCH_PANEL_ID } from "../constants";
import { useBranchCreationStore } from "./useBranchCreationStore";

export const useStartBranchCreation = () => {
	const { open } = usePanelToggle(BRANCH_PANEL_ID);
	const setIsCreating = useBranchCreationStore((state) => state.setIsCreating);

	return useCallback(() => {
		setIsCreating(true);
		open();
	}, [open, setIsCreating]);
};
