import { useWindowControlsSide, type WindowControlsSide } from "@core-ui/hooks/useWindowControlsSide";
import { useIsGesCloudMode } from "@ext/enterprise-cloud/utils/useIsGesCloudMode";

// Clears the window buttons: the macOS traffic lights, the 36px Windows caption buttons.
const TITLEBAR_OFFSET: Record<WindowControlsSide, string> = { left: "1rem", right: "2rem" };

export const useHomeTitlebarOffset = () => {
	const windowControlsSide = useWindowControlsSide();
	const isGesCloudMode = useIsGesCloudMode();

	if (!windowControlsSide) return "0rem";
	// Preserve the existing titlebar spacing of the regular desktop homepage; GES Cloud mode lays out its own.
	if (windowControlsSide === "left" && isGesCloudMode) return "0rem";
	return TITLEBAR_OFFSET[windowControlsSide];
};
