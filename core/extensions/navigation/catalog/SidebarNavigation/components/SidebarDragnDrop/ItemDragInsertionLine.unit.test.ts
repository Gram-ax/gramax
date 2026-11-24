import { ItemDragInsertionLine } from "@ext/navigation/catalog/SidebarNavigation/components/SidebarDragnDrop/ItemDragInsertionLine";
import { DropMode } from "@ext/navigation/catalog/SidebarNavigation/utils/dropMode";
import { render } from "@testing-library/react";
import { createElement } from "react";

describe("ItemDragInsertionLine", () => {
	const lineOf = (dropMode: DropMode, childOwnsSlotBelow?: boolean) =>
		render(createElement(ItemDragInsertionLine, { childOwnsSlotBelow, dropMode })).container.querySelector(
			'[data-sidebar="drag-insertion-line"]',
		);

	test("an open folder leaves its into line to the first child's before slot", () => {
		expect(lineOf(DropMode.Into, true)).toBeNull();
	});

	test("a group draws the into line although its children are on screen", () => {
		expect(lineOf(DropMode.Into, false)?.classList.contains("left-6")).toBe(true);
	});

	test("before and after draw wherever the row stands", () => {
		expect(lineOf(DropMode.Before, true)).not.toBeNull();
		expect(lineOf(DropMode.After, true)).not.toBeNull();
	});

	test("after with depthDelta shifts the insertion line left by indent steps", () => {
		const el = render(
			createElement(ItemDragInsertionLine, { depthDelta: 2, dropMode: DropMode.After }),
		).container.querySelector<HTMLElement>('[data-sidebar="drag-insertion-line"]');

		expect(el?.style.left).toBe("-35.5px");
	});
});
