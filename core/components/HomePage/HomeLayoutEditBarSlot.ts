import { createContext, useContext } from "react";

export interface HomeLayoutEditBarSlotValue {
	slot: HTMLElement | null;
	setSlot: (element: HTMLElement | null) => void;
}

export const HomeLayoutEditBarSlotContext = createContext<HomeLayoutEditBarSlotValue | null>(null);

export const useHomeLayoutEditBarSlot = () => useContext(HomeLayoutEditBarSlotContext);
