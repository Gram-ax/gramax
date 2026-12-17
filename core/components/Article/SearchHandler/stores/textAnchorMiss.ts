import { create } from "zustand";

interface TextAnchorMissStore {
	missedPath: string | null;
	setMissedPath: (path: string | null) => void;
}

export const useTextAnchorMissStore = create<TextAnchorMissStore>((set) => ({
	missedPath: null,
	setMissedPath: (missedPath) => set({ missedPath }),
}));
