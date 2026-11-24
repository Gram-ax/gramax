import { useDndContext } from "@dnd-kit/core";
import { useLayoutEffect } from "react";
import type { HomeSections } from "../utils/homeLayoutTypes";
import { cardId, folderId } from "./ids";

const mergeTargetIds = (layout: HomeSections) =>
	layout.flatMap((section) =>
		section.items.flatMap((item) => {
			if (item.type === "catalog") return [cardId(item.name)];
			return item.type === "folder" ? [folderId(item.id)] : [];
		}),
	);

// dnd-kit re-measures a droppable only when it mounts or resizes: a reflow that just moves a merge target would leave
// collision detection aiming at the place it left.
const MeasureDropTargetsOnReflow = ({ layout }: { layout: HomeSections }) => {
	const { active, measureDroppableContainers } = useDndContext();
	const isDragging = active !== null;

	useLayoutEffect(() => {
		if (isDragging) measureDroppableContainers(mergeTargetIds(layout));
	}, [isDragging, layout, measureDroppableContainers]);

	return null;
};

export default MeasureDropTargetsOnReflow;
