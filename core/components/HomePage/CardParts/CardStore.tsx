import { create } from "zustand";

interface CardStore {
	isLoading: Record<string, boolean>;
	setLoading: (catalogName: string, loading: boolean) => void;
}

const useCardStore = create<CardStore>((set) => ({
	isLoading: {},
	setLoading: (catalogName, loading) =>
		set((state) => ({
			isLoading: { ...state.isLoading, [catalogName]: loading },
		})),
}));

export const useCardLoading = (catalogName: string) => useCardStore((state) => state.isLoading[catalogName] ?? false);

export const setCardLoading = (catalogName: string, loading: boolean) =>
	useCardStore.getState().setLoading(catalogName, loading);
