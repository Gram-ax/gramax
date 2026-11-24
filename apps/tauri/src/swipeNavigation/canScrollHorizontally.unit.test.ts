import canScrollHorizontally from "./canScrollHorizontally";

interface ScrollerOptions {
	scrollLeft: number;
	scrollWidth?: number;
	clientWidth?: number;
	overflowX?: string;
}

const makeScroller = ({ scrollLeft, scrollWidth = 500, clientWidth = 200, overflowX = "auto" }: ScrollerOptions) => {
	const element = document.createElement("div");
	element.style.overflowX = overflowX;
	Object.defineProperty(element, "scrollWidth", { value: scrollWidth });
	Object.defineProperty(element, "clientWidth", { value: clientWidth });
	element.scrollLeft = scrollLeft;
	return element;
};

const mount = (...chain: HTMLElement[]) => {
	chain.reduce((parent, child) => {
		parent.append(child);
		return child;
	}, document.body as HTMLElement);
	return chain.at(-1);
};

describe("canScrollHorizontally", () => {
	afterEach(() => {
		document.body.innerHTML = "";
		document.body.removeAttribute("style");
		document.documentElement.removeAttribute("style");
		Reflect.deleteProperty(document.documentElement, "scrollWidth");
		Reflect.deleteProperty(document.documentElement, "clientWidth");
	});

	const overflowViewport = () => {
		// jsdom has no UA stylesheet, so <html> computes an empty overflow instead of the browser's `visible`.
		document.documentElement.style.overflowX = "visible";
		Object.defineProperty(document.documentElement, "scrollWidth", { value: 1200, configurable: true });
		Object.defineProperty(document.documentElement, "clientWidth", { value: 1000, configurable: true });
	};

	it("allows both directions inside a block scrolled to the middle", () => {
		const cell = mount(makeScroller({ scrollLeft: 50 }), document.createElement("span"));

		expect(canScrollHorizontally(cell, "back")).toBe(true);
		expect(canScrollHorizontally(cell, "forward")).toBe(true);
	});

	it("lets back navigation through at the left edge of the block", () => {
		const cell = mount(makeScroller({ scrollLeft: 0 }), document.createElement("span"));

		expect(canScrollHorizontally(cell, "back")).toBe(false);
		expect(canScrollHorizontally(cell, "forward")).toBe(true);
	});

	it("treats a block scrolled to its right edge as unable to scroll forward", () => {
		const cell = mount(makeScroller({ scrollLeft: 300 }), document.createElement("span"));

		expect(canScrollHorizontally(cell, "forward")).toBe(false);
	});

	it("ignores overflowing content clipped with overflow-x hidden", () => {
		const cell = mount(makeScroller({ scrollLeft: 50, overflowX: "hidden" }), document.createElement("span"));

		expect(canScrollHorizontally(cell, "back")).toBe(false);
	});

	it("checks every ancestor, not only the nearest scroller", () => {
		const cell = mount(
			makeScroller({ scrollLeft: 50 }),
			makeScroller({ scrollLeft: 0 }),
			document.createElement("span"),
		);

		expect(canScrollHorizontally(cell, "back")).toBe(true);
	});

	it("starts from the parent element of a text node target", () => {
		const scroller = mount(makeScroller({ scrollLeft: 50 }));
		const text = document.createTextNode("wide table cell");
		scroller.append(text);

		expect(canScrollHorizontally(text, "back")).toBe(true);
	});

	it("treats a text input with overflowing text as scrollable", () => {
		const input = document.createElement("input");
		Object.defineProperty(input, "scrollWidth", { value: 500 });
		Object.defineProperty(input, "clientWidth", { value: 200 });
		input.scrollLeft = 50;
		document.body.append(input);

		expect(canScrollHorizontally(input, "back")).toBe(true);
	});

	it("lets an overflowing viewport scroll when neither html nor body clips it", () => {
		overflowViewport();
		const cell = mount(document.createElement("span"));

		expect(canScrollHorizontally(cell, "forward")).toBe(true);
	});

	it("treats the viewport as clipped when body hides the overflow", () => {
		overflowViewport();
		document.body.style.overflowX = "hidden";
		const cell = mount(document.createElement("span"));

		expect(canScrollHorizontally(cell, "forward")).toBe(false);
	});

	it("returns false for a target outside the DOM tree", () => {
		expect(canScrollHorizontally(null, "back")).toBe(false);
		expect(canScrollHorizontally(window, "back")).toBe(false);
	});
});
