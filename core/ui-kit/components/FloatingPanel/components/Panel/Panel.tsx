import { useCallback } from "react";
import { usePanelDrag } from "../../hooks/usePanelDrag";
import { useFloatingPanelStore } from "../../store/useFloatingPanelStore";
import type { PanelId } from "../../types/FloatingPanelTypes";
import { DockedPanelView } from "./Docked/DockedPanelView";
import { FloatingPanelView } from "./Floating/FloatingPanelView";

type PanelProps = {
	id: PanelId;
	onClose: () => void;
	presenceState: "open" | "closed";
};

export const Panel = ({ id, onClose, presenceState }: PanelProps) => {
	const title = useFloatingPanelStore((state) => state.panels[id].title);
	const position = useFloatingPanelStore((state) => state.panels[id].position);
	const zIndex = useFloatingPanelStore((state) => state.panels[id].zIndex);
	const dockedSide = useFloatingPanelStore((state) => state.panels[id].dockedSide);
	const isMaximized = useFloatingPanelStore((state) => state.panels[id].isMaximized);
	const interactionDisabled = useFloatingPanelStore((state) => state.panels[id].interactionDisabled);
	const animationOrigin = useFloatingPanelStore((state) => state.panels[id].animationOrigin);
	const bringToFront = useFloatingPanelStore((state) => state.bringToFront);
	const drag = usePanelDrag(id);

	const handleActivate = useCallback(() => bringToFront(id), [bringToFront, id]);

	if (dockedSide) {
		return (
			<DockedPanelView
				drag={drag}
				id={id}
				interactionDisabled={interactionDisabled}
				onClose={onClose}
				onDragStart={handleActivate}
				title={title}
				zIndex={zIndex}
			/>
		);
	}

	if (!position) return null;

	return (
		<FloatingPanelView
			animationOrigin={animationOrigin}
			drag={drag}
			id={id}
			interactionDisabled={interactionDisabled}
			isMaximized={isMaximized}
			onActivate={handleActivate}
			onClose={onClose}
			position={position}
			presenceState={presenceState}
			title={title}
			zIndex={zIndex}
		/>
	);
};
