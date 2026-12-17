import { createContext, useContext, useState } from "react";

/** `undefined` means the button is not inside our `DropdownMenu` wrapper — Radix sets `data-state` itself then. */
export const DropdownMenuOpenContext = createContext<boolean | undefined>(undefined);

export const useDropdownMenuOpen = () => useContext(DropdownMenuOpenContext);

/** Whether the menu has opened at least once: until then its content is not mounted. Outside our wrapper — always. */
export const useDropdownMenuHasOpened = () => {
	const open = useContext(DropdownMenuOpenContext);
	const [hasOpened, setHasOpened] = useState(false);
	if (open && !hasOpened) setHasOpened(true);
	return open === undefined || open || hasOpened;
};
