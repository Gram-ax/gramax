/**
 * @jest-environment jsdom
 */
import dragFromChromeOnly from "@ext/markdown/elements/openApi/edit/logic/dragFromChromeOnly";
import type { MouseEvent } from "react";

const block = () => {
	const wrapper = document.createElement("div");
	wrapper.draggable = false;
	// The block as the editor draws it: its own frame around the viewer, and the document inside the viewer.
	wrapper.innerHTML =
		'<div class="edge"></div><div class="openapi-block"><div class="skeleton"></div><openapi-doc><table><tr><td class="cell">x</td></tr></table></openapi-doc></div>';
	return wrapper;
};

const press = (wrapper: HTMLElement, selector: string) => {
	dragFromChromeOnly({
		currentTarget: wrapper,
		target: wrapper.querySelector(selector),
	} as unknown as MouseEvent<HTMLElement>);
	return wrapper.draggable;
};

describe("An OpenAPI block in the editor", () => {
	test("is read, not moved, when pressed on the specification", () => {
		expect(press(block(), ".cell")).toBe(false);
	});

	test("is moved when pressed on its own edge", () => {
		expect(press(block(), ".edge")).toBe(true);
	});

	// The frame around the viewer is the block's, not the specification's: a press on it is how the node is
	// selected — and the block's toolbar is reachable no other way — and how the block is moved.
	test("is moved when pressed on the frame around the specification", () => {
		expect(press(block(), ".openapi-block")).toBe(true);
	});

	test("is moved when pressed while the viewer is still loading", () => {
		expect(press(block(), ".skeleton")).toBe(true);
	});

	test("goes back to reading after a press on the edge", () => {
		const wrapper = block();
		press(wrapper, ".edge");

		expect(press(wrapper, ".cell")).toBe(false);
	});
});
