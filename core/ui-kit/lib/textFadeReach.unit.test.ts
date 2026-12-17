import { measureFadeReach } from "./textFadeReach";

const place = (element: Element, left: number, right: number, top = 0, bottom = 20) => {
	element.getBoundingClientRect = () =>
		({ left, right, top, bottom, width: right - left, height: bottom - top }) as DOMRect;
	element.getClientRects = () => [element.getBoundingClientRect()] as unknown as DOMRectList;
};

const hide = (element: Element) => {
	element.getClientRects = () => [] as unknown as DOMRectList;
};

describe("Fade reach", () => {
	let row: HTMLElement;
	let title: HTMLElement;
	let text: HTMLElement;

	beforeEach(() => {
		document.body.innerHTML = `
			<div id="row" style="overflow: hidden">
				<span id="title"><span id="text" class="truncate">A long title</span></span>
			</div>`;
		row = document.getElementById("row");
		title = document.getElementById("title");
		text = document.getElementById("text");
		place(row, 0, 300);
		place(title, 8, 250);
		place(text, 8, 250);
	});

	test("runs to the edge of the surface the text sits on when nothing is beside it", () => {
		expect(measureFadeReach(text, 250)).toBe(50);
	});

	test("stops at the box beside the text in its row", () => {
		const chevron = document.createElement("span");
		row.append(chevron);
		place(chevron, 256, 272);
		expect(measureFadeReach(text, 250)).toBe(6);
	});

	test("stops at the icon of a button beside the text, not at the button's empty padding", () => {
		const buttons = document.createElement("span");
		const button = document.createElement("span");
		const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
		button.append(icon);
		buttons.append(button);
		row.append(buttons);
		place(buttons, 258, 300);
		place(button, 258, 282);
		place(icon, 262, 278);
		expect(measureFadeReach(text, 250)).toBe(12);
	});

	test("stops at a button beside the text that paints its padding", () => {
		const button = document.createElement("span");
		button.style.backgroundColor = "rgb(1, 2, 3)";
		const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
		button.append(icon);
		row.append(button);
		place(button, 258, 282);
		place(icon, 262, 278);
		expect(measureFadeReach(text, 250)).toBe(8);
	});

	test("stops at a displayed zero-width box beside the text", () => {
		const marker = document.createElement("span");
		row.append(marker);
		place(marker, 250, 250, 10, 10);
		expect(measureFadeReach(text, 250)).toBe(0);
	});

	test("passes over boxes that are not displayed, laid out of flow, or on another line", () => {
		const hidden = document.createElement("span");
		const overlay = document.createElement("span");
		overlay.style.position = "absolute";
		const below = document.createElement("span");
		row.append(hidden, overlay, below);
		place(hidden, 256, 272);
		hide(hidden);
		place(overlay, 240, 300);
		place(below, 260, 280, 24, 44);
		expect(measureFadeReach(text, 250)).toBe(50);
	});

	test("keeps the text's own box when no surface ends it", () => {
		row.style.overflow = "visible";
		expect(measureFadeReach(text, 250)).toBe(0);
	});
});
