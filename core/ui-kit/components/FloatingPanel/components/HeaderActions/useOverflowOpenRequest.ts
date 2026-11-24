import { useCallback, useRef, useState } from "react";

export const useOverflowOpenRequest = () => {
	const [openRequest, setOpenRequest] = useState<number | null>(null);
	const pendingRef = useRef<number | null>(null);

	const requestOpen = useCallback((rank: number) => {
		pendingRef.current = rank;
	}, []);

	const consumeOpenRequest = useCallback(() => setOpenRequest(null), []);

	const onMenuOpenChange = useCallback((open: boolean) => {
		if (open || pendingRef.current === null) return;
		setOpenRequest(pendingRef.current);
	}, []);

	// the menu hands focus back to «…» after the popover has opened, and the popover would close on that blur
	const onMenuCloseAutoFocus = useCallback((event: Event) => {
		if (pendingRef.current === null) return;
		pendingRef.current = null;
		event.preventDefault();
	}, []);

	return { openRequest, requestOpen, consumeOpenRequest, onMenuOpenChange, onMenuCloseAutoFocus };
};
