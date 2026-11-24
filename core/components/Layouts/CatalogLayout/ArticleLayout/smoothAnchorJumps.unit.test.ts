import { smoothAnchorJumps } from "./smoothAnchorJumps";

const setUp = () => {
	document.body.innerHTML = `
		<nav><a id="toc" href="#heading">Heading</a><a id="other" href="/other#heading">Other</a><a id="outside" href="#panel">Panel</a></nav>
		<div id="panel"></div>
		<div id="scroller"><h2 id="heading">Heading</h2></div>`;
	const scroller = document.getElementById("scroller");
	const scrollBehaviorAtJump: string[] = [];
	const recordJump = (event: MouseEvent) => {
		scrollBehaviorAtJump.push(scroller.style.scrollBehavior);
		event.preventDefault();
	};
	const release = smoothAnchorJumps(scroller);
	// Registered after the handler under test, so it sees the style the browser jumps with.
	document.addEventListener("click", recordJump);
	const click = (id: string, init: MouseEventInit = {}) =>
		document
			.getElementById(id)
			.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, ...init }));
	return {
		scroller,
		scrollBehaviorAtJump,
		click,
		cleanUp: () => {
			document.removeEventListener("click", recordJump);
			release();
		},
	};
};

describe("smoothAnchorJumps", () => {
	beforeEach(() => jest.useFakeTimers());
	afterEach(() => jest.useRealTimers());

	it("scrolls smoothly to a heading the table of contents links to", () => {
		const { scroller, scrollBehaviorAtJump, click, cleanUp } = setUp();

		click("toc");

		expect(scrollBehaviorAtJump).toEqual(["smooth"]);
		jest.runAllTimers();
		expect(scroller.style.scrollBehavior).toBe("");
		cleanUp();
	});

	it("leaves the scroller instant for links to another page, outside the article or opened with a modifier", () => {
		const { scrollBehaviorAtJump, click, cleanUp } = setUp();

		click("other");
		click("outside");
		click("toc", { metaKey: true });
		click("toc", { ctrlKey: true });

		expect(scrollBehaviorAtJump).toEqual(["", "", "", ""]);
		cleanUp();
	});

	it("keeps the jump instant for a reader who asked for reduced motion", () => {
		const originalMatchMedia = window.matchMedia;
		window.matchMedia = ((query: string) => ({ matches: query.includes("reduce") })) as typeof window.matchMedia;
		const { scrollBehaviorAtJump, click, cleanUp } = setUp();

		click("toc");

		expect(scrollBehaviorAtJump).toEqual([""]);
		cleanUp();
		window.matchMedia = originalMatchMedia;
	});
});
