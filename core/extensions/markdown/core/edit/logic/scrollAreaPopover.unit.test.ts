import { getScrollAreaPopoverModifiers } from "@ext/markdown/core/edit/logic/scrollAreaPopover";
import { createPopper, type Placement } from "@popperjs/core";

const rect = (x: number, y: number, width: number, height: number): DOMRect => ({
	x,
	y,
	width,
	height,
	top: y,
	left: x,
	bottom: y + height,
	right: x + width,
	toJSON: () => ({}),
});

// A card at y 100..500 whose scrolling body shows y 200..460; with the 8px padding a popover fits in y 208..452.
const renderCardPopover = (placement: Placement, anchorX: number, anchorWidth: number, popoverWidth: number) => {
	const card = document.createElement("div");
	card.className = "article-content-wrapper";
	const editorDom = document.createElement("div");
	const popover = document.createElement("div");
	const scrollingBody = document.createElement("div");
	scrollingBody.style.overflowY = "auto";
	scrollingBody.append(editorDom);
	card.append(scrollingBody, popover);
	document.body.append(card);
	card.getBoundingClientRect = () => rect(100, 100, 600, 400);
	scrollingBody.getBoundingClientRect = () => rect(100, 200, 600, 260);
	Object.defineProperties(scrollingBody, { clientWidth: { value: 600 }, clientHeight: { value: 260 } });
	popover.getBoundingClientRect = () => rect(0, 0, popoverWidth, 40);
	Object.defineProperties(card, { clientWidth: { value: 600 }, clientHeight: { value: 400 } });
	Object.defineProperties(popover, { offsetWidth: { value: popoverWidth }, offsetHeight: { value: 40 } });
	const width = jest.spyOn(document.documentElement, "clientWidth", "get").mockReturnValue(1024);
	const height = jest.spyOn(document.documentElement, "clientHeight", "get").mockReturnValue(768);
	const editor = { view: { dom: editorDom } };
	const anchor = { top: 0, height: 0 };
	const popper = createPopper(
		{
			getBoundingClientRect: () => rect(anchorX, anchor.top, anchorWidth, anchor.height),
			contextElement: editorDom,
		},
		popover,
		{ strategy: "fixed", placement, modifiers: getScrollAreaPopoverModifiers(editor as never, card) },
	);
	const moveAnchor = (top: number, size: number) => {
		anchor.top = top;
		anchor.height = size;
		popper.forceUpdate();
		const { y } = popper.state.modifiersData.popperOffsets;
		return {
			top: y + top - popper.state.rects.reference.y,
			placement: popper.state.placement,
			visibility: popper.state.styles.popper.visibility,
		};
	};
	const cleanup = () => {
		popper.destroy();
		card.remove();
		width.mockRestore();
		height.mockRestore();
	};
	return { moveAnchor, cleanup };
};

test("scroll area positioning preserves flip, contains tall images and hides offscreen selections", () => {
	const { moveAnchor, cleanup } = renderCardPopover("top-end", 150, 400, 200);
	try {
		for (const [top, size] of [
			[300, 90],
			[230, 80],
			[150, 2000],
			[-500, 2000],
			[-2000, 100],
			[300, 90],
		]) {
			const popover = moveAnchor(top, size);
			expect(popover.top).toBeGreaterThanOrEqual(208);
			expect(popover.top + 40).toBeLessThanOrEqual(452);
			expect(popover.visibility).toBe(top === -2000 ? "hidden" : "visible");
			if (top === 230) {
				expect(popover.placement).toBe("bottom-end");
				expect(popover.top).toBeGreaterThanOrEqual(top + size);
			}
			if (top === 300) expect(popover.top + 40).toBeLessThanOrEqual(top);
		}
	} finally {
		cleanup();
	}
});

test("a link menu follows its link inside the card and hides once the link scrolls out of it", () => {
	const { moveAnchor, cleanup } = renderCardPopover("bottom-start", 150, 60, 300);
	try {
		expect(moveAnchor(250, 20)).toEqual({ top: 270, placement: "bottom-start", visibility: "visible" });
		expect(moveAnchor(420, 20)).toEqual({ top: 380, placement: "top-start", visibility: "visible" });
		expect(moveAnchor(-300, 20).visibility).toBe("hidden");
		expect(moveAnchor(900, 20).visibility).toBe("hidden");
		expect(moveAnchor(250, 20)).toEqual({ top: 270, placement: "bottom-start", visibility: "visible" });
	} finally {
		cleanup();
	}
});
