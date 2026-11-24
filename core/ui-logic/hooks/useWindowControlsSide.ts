import IsMacService from "@core-ui/ContextServices/IsMac";
import { useIsWindowsDesktop } from "@core-ui/hooks/useIsWindowsDesktop";
import { usePlatform } from "@core-ui/hooks/usePlatform";

export type WindowControlsSide = "left" | "right";

declare global {
	interface Window {
		/** Set by the desktop app started with `--native-titlebar` (shared/window.rs): Windows keeps the system frame. */
		gramaxNativeTitlebar?: boolean;
	}
}

export const isNativeTitlebarRequested = () => typeof window !== "undefined" && window.gramaxNativeTitlebar === true;

// Desktop windows on macOS (TitleBarStyle::Overlay) and Windows (undecorated) run the page under the title bar;
// null where the system draws its own.
export const useWindowControlsSide = (): WindowControlsSide | null => {
	const { isTauri } = usePlatform();
	const isMac = IsMacService.value;
	const isWindowsDesktop = useIsWindowsDesktop();

	if (isTauri && isMac) return "left";
	if (isWindowsDesktop && !isNativeTitlebarRequested()) return "right";
	return null;
};
