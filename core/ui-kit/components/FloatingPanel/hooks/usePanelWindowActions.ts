import { useMemo } from "react";
import { PANEL_DEFAULT_HEIGHT, PANEL_DEFAULT_WIDTH } from "../constants";
import { useFloatingPanelStore } from "../store/useFloatingPanelStore";
import type { PanelId } from "../types/FloatingPanelTypes";
import { clampPosition } from "../utils/clampPosition";

export const usePanelWindowActions = (id: PanelId) => {
	const dockPanel = useFloatingPanelStore((state) => state.dockPanel);
	const undockPanel = useFloatingPanelStore((state) => state.undockPanel);
	const maximizePanel = useFloatingPanelStore((state) => state.maximizePanel);
	const restorePanel = useFloatingPanelStore((state) => state.restorePanel);
	const resetSizeAndPosition = useFloatingPanelStore((state) => state.resetSizeAndPosition);

	return useMemo(
		() => ({
			dockRight: () => dockPanel(id, "right"),
			undock: () => {
				const position = useFloatingPanelStore.getState().panels[id]?.position;
				undockPanel(
					id,
					position ??
						clampPosition({ x: 0, y: 0 }, { width: PANEL_DEFAULT_WIDTH, height: PANEL_DEFAULT_HEIGHT }),
				);
			},
			maximize: () => maximizePanel(id),
			restore: () => restorePanel(id),
			resetSize: () => resetSizeAndPosition(id),
		}),
		[id, dockPanel, undockPanel, maximizePanel, restorePanel, resetSizeAndPosition],
	);
};
