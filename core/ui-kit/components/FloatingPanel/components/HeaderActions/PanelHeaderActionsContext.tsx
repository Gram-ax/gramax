import { createContext, type RefObject, useContext } from "react";

export interface HeaderActionEntry {
	marker: HTMLElement;
	width: number;
	indicator: boolean;
}

export interface PanelHeaderActionsScope {
	placement: "bar" | "menu";
	hiddenCount: number;
	rankFromEnd: ReadonlyMap<string, number>;
	register: (key: string, entry: HeaderActionEntry) => void;
	unregister: (key: string) => void;
	overflowAnchorRef: RefObject<HTMLButtonElement>;
	openRequest: number | null;
	requestOpen: (rank: number) => void;
	consumeOpenRequest: () => void;
}

export const PanelHeaderActionsContext = createContext<PanelHeaderActionsScope | null>(null);

export const usePanelHeaderActionsScope = () => useContext(PanelHeaderActionsContext);
