import { create } from "zustand";

interface BranchCreationState {
	isCreating: boolean;
	setIsCreating: (isCreating: boolean) => void;
}

export const useBranchCreationStore = create<BranchCreationState>((set) => ({
	isCreating: false,
	setIsCreating: (isCreating) => set({ isCreating }),
}));
