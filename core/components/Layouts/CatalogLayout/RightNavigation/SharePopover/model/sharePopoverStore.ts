import type { ItemLink } from "@ext/navigation/NavigationLinks";
import { create } from "zustand";
import type { SharePopoverPreferences } from "./sharePopoverPreferences";

const initialPreferences: SharePopoverPreferences = {
	exportFormat: "pdf",
	exportLevel: "article",
	shareLevel: "catalog",
	tab: "share",
	webPublishLevel: "catalog",
};

interface SharePopoverState {
	isOpen: boolean;
	preferences: SharePopoverPreferences;
	/** The tree item a menu opened the popover for; `null` is the open article. */
	target: ItemLink | null;
	setOpen: (open: boolean) => void;
	changePreferences: (preferences: Partial<SharePopoverPreferences>) => void;
	open: (preferences: Partial<SharePopoverPreferences>, target?: ItemLink) => void;
}

export const useSharePopoverStore = create<SharePopoverState>((set) => ({
	isOpen: false,
	preferences: initialPreferences,
	target: null,
	setOpen: (isOpen) => set(isOpen ? { isOpen } : { isOpen, target: null }),
	changePreferences: (preferences) => set((state) => ({ preferences: { ...state.preferences, ...preferences } })),
	open: (preferences, target) =>
		set((state) => ({
			isOpen: true,
			preferences: { ...state.preferences, ...preferences },
			target: target ?? null,
		})),
}));

export const resetSharePopoverStore = () =>
	useSharePopoverStore.setState({ isOpen: false, preferences: initialPreferences, target: null });

/** The item the popover shares and exports: the tree item it was opened for, or else the open article. */
export type ShareTarget = { isArticle: boolean; refPath?: string; pathname: string; title?: string };
