import type { CollisionDetection } from "@dnd-kit/core";

export const isOverElement = (
	{ pointerCoordinates, collisionRect }: Parameters<CollisionDetection>[0],
	element: HTMLElement | null | undefined,
	bottomBoundary?: number,
) => {
	if (!element) return false;
	const { x, y } = pointerCoordinates ?? {
		x: collisionRect.left + collisionRect.width / 2,
		y: collisionRect.top + collisionRect.height / 2,
	};
	const { left, right, top, bottom } = element.getBoundingClientRect();
	return x >= left && x < right && y >= top && y < (bottomBoundary ?? bottom);
};
