/**
 * @jest-environment node
 */

import { homepageCollisionDetection } from "./homepageCollisionDetection";
import { cardId, folderId, GROUP_ID_PREFIX, widgetId } from "./ids";

type CollisionArgs = Parameters<typeof homepageCollisionDetection>[0];

const rect = (left: number, top: number, width: number, height: number) => ({
	bottom: top + height,
	height,
	left,
	right: left + width,
	top,
	width,
});

const droppable = (id: string) => ({ id }) as CollisionArgs["droppableContainers"][number];

const detect = (activeId: string, box: ReturnType<typeof rect>) => {
	const rects: [string, ReturnType<typeof rect>][] = [
		[`${GROUP_ID_PREFIX}first`, rect(0, 0, 400, 400)],
		[cardId("a"), rect(0, 0, 100, 100)],
		[widgetId("w"), rect(110, 0, 210, 100)],
		[folderId("f"), rect(0, 110, 100, 100)],
	];
	return homepageCollisionDetection({
		active: { id: activeId },
		collisionRect: box,
		droppableContainers: rects.map(([id]) => droppable(id)),
		droppableRects: new Map(rects),
		pointerCoordinates: { x: box.left, y: box.top },
	} as CollisionArgs);
};

describe("homepageCollisionDetection", () => {
	test("a section is dropped among sections", () => {
		expect(detect(`${GROUP_ID_PREFIX}first`, rect(0, 0, 10, 10))[0]?.id).toBe(`${GROUP_ID_PREFIX}first`);
	});

	test("a catalog looks for the nearest catalog or folder to merge into, never a widget", () => {
		expect(detect(cardId("x"), rect(160, 0, 100, 100))[0]?.id).toBe(cardId("a"));
		expect(detect(cardId("x"), rect(0, 120, 100, 100))[0]?.id).toBe(folderId("f"));
	});

	test("a dragged folder or widget has no target: planDrop places it", () => {
		expect(detect(folderId("f"), rect(0, 0, 100, 100))).toEqual([]);
		expect(detect(widgetId("w"), rect(0, 0, 100, 100))).toEqual([]);
	});
});
