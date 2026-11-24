import type { WindowControlsSide } from "@core-ui/hooks/useWindowControlsSide";
import { useLayoutEffect } from "react";

// The height of the default Windows 11 caption buttons.
export const WINDOWS_TITLEBAR_HEIGHT = "36px";

const TITLEBAR_OFFSET: Record<WindowControlsSide, string> = { left: "1.45rem", right: WINDOWS_TITLEBAR_HEIGHT };

export const useNativeTitlebarOffset = (windowControlsSide: WindowControlsSide | null) => {
	useLayoutEffect(() => {
		if (!windowControlsSide) return;

		const offset = TITLEBAR_OFFSET[windowControlsSide];
		const style = document.documentElement.style;
		style.setProperty("--catalog-titlebar-offset", offset);
		if (windowControlsSide === "right") style.setProperty("--catalog-titlebar-offset-right", offset);
		return () => {
			style.removeProperty("--catalog-titlebar-offset");
			style.removeProperty("--catalog-titlebar-offset-right");
		};
	}, [windowControlsSide]);
};
