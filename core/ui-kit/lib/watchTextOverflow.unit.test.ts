import { watchTextOverflow } from "./watchTextOverflow";

const observed = new Set<Element>();
let notifySizes: (targets: Element[]) => void;

class FakeResizeObserver {
	constructor(callback: (entries: { target: Element }[]) => void) {
		notifySizes = (targets) => callback(targets.map((target) => ({ target })));
	}
	observe(target: Element) {
		if (observed.has(target)) return;
		observed.add(target);
		notifySizes([target]);
	}
	unobserve(target: Element) {
		observed.delete(target);
	}
	disconnect() {
		observed.clear();
	}
}

const setWidths = (element: Element, scrollWidth: number, clientWidth: number) => {
	Object.defineProperty(element, "scrollWidth", { configurable: true, value: scrollWidth });
	Object.defineProperty(element, "clientWidth", { configurable: true, value: clientWidth });
};

const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve));
const flushMutations = () => new Promise((resolve) => setTimeout(resolve));

describe("watchTextOverflow", () => {
	let stop: () => void;
	let fonts: EventTarget;
	let resolveFontsReady: () => void;
	const originalFonts = Object.getOwnPropertyDescriptor(document, "fonts");

	beforeEach(() => {
		fonts = new EventTarget();
		const ready = new Promise<void>((resolve) => {
			resolveFontsReady = resolve;
		});
		Object.defineProperty(document, "fonts", { configurable: true, value: Object.assign(fonts, { ready }) });
		global.ResizeObserver = FakeResizeObserver as unknown as typeof ResizeObserver;
		document.body.innerHTML = '<div class="truncate" id="long">long</div><div class="truncate" id="short">s</div>';
		setWidths(document.getElementById("long"), 300, 100);
		setWidths(document.getElementById("short"), 20, 100);
		stop = watchTextOverflow(document.body, { markOverflow: true });
	});

	afterEach(() => {
		stop();
		if (originalFonts) Object.defineProperty(document, "fonts", originalFonts);
		else Reflect.deleteProperty(document, "fonts");
	});

	test("marks only the text that overflows", async () => {
		await nextFrame();
		expect(document.getElementById("long").hasAttribute("data-text-overflow")).toBe(true);
		expect(document.getElementById("short").hasAttribute("data-text-overflow")).toBe(false);
	});

	test("unmarks text that fits after a resize", async () => {
		const long = document.getElementById("long");
		await nextFrame();
		setWidths(long, 300, 400);
		notifySizes([long]);
		await nextFrame();
		expect(long.hasAttribute("data-text-overflow")).toBe(false);
	});

	test("marks text that grows past its box without a resize", async () => {
		const short = document.getElementById("short");
		await nextFrame();
		setWidths(short, 200, 100);
		(short.firstChild as Text).data = "now much longer";
		await flushMutations();
		await nextFrame();
		expect(short.hasAttribute("data-text-overflow")).toBe(true);
	});

	test.each(["data-active", "class"])("remeasures fading text when its parent's %s changes", async (attribute) => {
		const parent = document.createElement("button");
		const title = document.createElement("span");
		title.className = "truncate";
		setWidths(title, 137, 137);
		parent.append(title);
		document.body.append(parent);
		await flushMutations();
		await nextFrame();
		expect(title.hasAttribute("data-text-overflow")).toBe(false);

		// An inherited font weight can change scrollWidth without resizing the text box.
		setWidths(title, 138, 137);
		parent.setAttribute(attribute, attribute === "class" ? "font-medium" : "true");
		await flushMutations();
		await nextFrame();
		expect(title.hasAttribute("data-text-overflow")).toBe(true);

		setWidths(title, 137, 137);
		parent.removeAttribute(attribute);
		await flushMutations();
		await nextFrame();
		expect(title.hasAttribute("data-text-overflow")).toBe(false);
	});

	test.each(["ready", "loadingdone"])("remeasures fitting fields and text after fonts %s", async (signal) => {
		const text = document.getElementById("short");
		const input = document.createElement("input");
		const textarea = document.createElement("textarea");
		setWidths(input, 100, 100);
		Object.defineProperty(textarea, "clientHeight", { configurable: true, value: 100 });
		Object.defineProperty(textarea, "scrollHeight", { configurable: true, value: 100 });
		document.body.append(input, textarea);
		await flushMutations();
		await nextFrame();
		for (const element of [text, input, textarea]) expect(element.hasAttribute("data-text-overflow")).toBe(false);

		setWidths(text, 200, 100);
		setWidths(input, 200, 100);
		Object.defineProperty(textarea, "scrollHeight", { configurable: true, value: 200 });
		if (signal === "ready") resolveFontsReady();
		else fonts.dispatchEvent(new Event("loadingdone"));
		await Promise.resolve();
		await nextFrame();
		for (const element of [text, input, textarea]) expect(element.hasAttribute("data-text-overflow")).toBe(true);

		setWidths(text, 20, 100);
		setWidths(input, 100, 100);
		Object.defineProperty(textarea, "scrollHeight", { configurable: true, value: 100 });
		fonts.dispatchEvent(new Event("loadingdone"));
		await nextFrame();
		for (const element of [text, input, textarea]) expect(element.hasAttribute("data-text-overflow")).toBe(false);
	});

	test("ignores font readiness and later font loads after cleanup", async () => {
		await nextFrame();
		const text = document.getElementById("short");
		const measure = jest.fn(() => 200);
		Object.defineProperty(text, "scrollWidth", { configurable: true, get: measure });
		stop();

		resolveFontsReady();
		fonts.dispatchEvent(new Event("loadingdone"));
		await Promise.resolve();
		await nextFrame();
		expect(measure).not.toHaveBeenCalled();
		expect(text.hasAttribute("data-text-overflow")).toBe(false);
	});

	test("waits for fonts first requested while measuring layout", async () => {
		stop();
		Object.assign(fonts, { ready: Promise.resolve() });
		let finishFontLoad: () => void;
		const loading = new Promise<void>((resolve) => {
			finishFontLoad = resolve;
		});
		const text = document.getElementById("short");
		let width = 20;
		Object.defineProperty(text, "scrollWidth", {
			configurable: true,
			get: () => {
				Object.assign(fonts, { ready: loading });
				return width;
			},
		});
		stop = watchTextOverflow(document.body, { markOverflow: true });
		await nextFrame();
		expect(text.hasAttribute("data-text-overflow")).toBe(false);

		width = 200;
		finishFontLoad();
		await Promise.resolve();
		await nextFrame();
		expect(text.hasAttribute("data-text-overflow")).toBe(true);
	});

	test("watches fading text added later and forgets removed text", async () => {
		const added = document.createElement("span");
		added.className = "line-clamp-2";
		setWidths(added, 100, 100);
		Object.defineProperty(added, "scrollHeight", { value: 60 });
		Object.defineProperty(added, "clientHeight", { value: 40 });
		document.body.append(added);
		await flushMutations();
		await nextFrame();
		expect(added.hasAttribute("data-text-overflow")).toBe(true);

		added.remove();
		await flushMutations();
		expect(observed.has(added)).toBe(false);
	});

	test.each(["[&>span]:line-clamp-1", "[&>span:last-child]:truncate"])(
		"watches the child faded by %s rather than its fitting parent",
		async (variant) => {
			const parent = document.createElement("button");
			parent.className = variant;
			const text = document.createElement("span");
			text.textContent = "long";
			setWidths(parent, 100, 100);
			setWidths(text, 300, 100);
			parent.append(text);
			document.body.append(parent);
			await flushMutations();
			await nextFrame();
			expect(text.hasAttribute("data-text-overflow")).toBe(true);
			expect(parent.hasAttribute("data-text-overflow")).toBe(false);

			setWidths(text, 50, 100);
			(text.firstChild as Text).data = "short";
			await flushMutations();
			await nextFrame();
			expect(text.hasAttribute("data-text-overflow")).toBe(false);

			text.remove();
			await flushMutations();
			expect(observed.has(text)).toBe(false);
		},
	);

	test("leaves controls opting out of a parent's fade unobserved", async () => {
		const parent = document.createElement("button");
		parent.className = "[&>span:last-child]:truncate";
		const controls = document.createElement("span");
		controls.className = "text-fade-none";
		setWidths(controls, 300, 100);
		parent.append(controls);
		const direct = document.createElement("span");
		direct.className = "truncate text-fade-none";
		setWidths(direct, 300, 100);
		document.body.append(parent, direct);
		await flushMutations();
		await nextFrame();

		for (const element of [controls, direct]) {
			expect(observed.has(element)).toBe(false);
			expect(element.hasAttribute("data-text-overflow")).toBe(false);
			expect(element.hasAttribute("data-text-fade-reach")).toBe(false);
		}
	});

	describe("input", () => {
		let input: HTMLInputElement;

		const setScroll = (scrollLeft: number, scrollWidth: number, clientWidth: number) => {
			setWidths(input, scrollWidth, clientWidth);
			input.scrollLeft = scrollLeft;
		};

		beforeEach(async () => {
			input = document.createElement("input");
			input.setAttribute("data-input-group-element", "input");
			setScroll(0, 300, 100);
			document.body.append(input);
			await flushMutations();
			await nextFrame();
		});

		test("fades a value that does not fit", () => {
			expect(input.hasAttribute("data-text-overflow")).toBe(true);
		});

		test("does not fade a value that fits after typing", async () => {
			setScroll(0, 100, 100);
			input.dispatchEvent(new Event("input", { bubbles: true }));
			await nextFrame();
			expect(input.hasAttribute("data-text-overflow")).toBe(false);
		});

		test("lifts the fade when the value is scrolled to its end", async () => {
			setScroll(200, 300, 100);
			input.dispatchEvent(new Event("scroll"));
			await nextFrame();
			expect(input.hasAttribute("data-text-overflow")).toBe(false);
		});

		test("follows a value set from outside", async () => {
			setScroll(0, 100, 100);
			input.setAttribute("value", "short");
			await flushMutations();
			await nextFrame();
			expect(input.hasAttribute("data-text-overflow")).toBe(false);
		});

		test("marks a value scrolled from its start", async () => {
			expect(input.hasAttribute("data-text-scrolled")).toBe(false);
			setScroll(50, 300, 100);
			input.dispatchEvent(new Event("scroll"));
			await nextFrame();
			expect(input.hasAttribute("data-text-scrolled")).toBe(true);
			expect(input.hasAttribute("data-text-overflow")).toBe(true);
		});

		test("scrolls a value on to its end room when the caret is after its last character", async () => {
			input.value = "a long value";
			input.focus();
			input.setSelectionRange(input.value.length, input.value.length);
			setScroll(188, 300, 100);
			document.dispatchEvent(new Event("selectionchange"));
			await nextFrame();
			expect(input.scrollLeft).toBe(200);
			expect(input.hasAttribute("data-text-overflow")).toBe(false);
			expect(input.hasAttribute("data-text-scrolled")).toBe(true);
		});

		test("leaves a value scrolled away from a caret after its last character", async () => {
			input.value = "a long value";
			input.focus();
			input.setSelectionRange(input.value.length, input.value.length);
			await nextFrame();
			setScroll(50, 300, 100);
			input.dispatchEvent(new Event("scroll"));
			await nextFrame();
			expect(input.scrollLeft).toBe(50);
			expect(input.hasAttribute("data-text-overflow")).toBe(true);
			expect(input.hasAttribute("data-text-scrolled")).toBe(true);
		});

		test("leaves a value scrolled away from a caret before its first character", async () => {
			input.value = "a long value";
			input.focus();
			input.setSelectionRange(0, 0);
			await nextFrame();
			setScroll(50, 300, 100);
			input.dispatchEvent(new Event("scroll"));
			await nextFrame();
			expect(input.scrollLeft).toBe(50);
		});

		test("stops dimming the last character once a cut value is scrolled to its end", async () => {
			input.style.paddingRight = "12px";
			input.setAttribute("data-text-overflow", "");
			setScroll(188, 300, 100);
			input.dispatchEvent(new Event("scroll"));
			await nextFrame();
			expect(input.hasAttribute("data-text-overflow")).toBe(true);
			expect(input.hasAttribute("data-text-end-shown")).toBe(true);

			setScroll(100, 300, 100);
			input.dispatchEvent(new Event("scroll"));
			await nextFrame();
			expect(input.hasAttribute("data-text-end-shown")).toBe(false);
		});

		test("keeps the fade while the caret is inside the value", async () => {
			input.value = "a long value";
			input.focus();
			input.setSelectionRange(2, 2);
			setScroll(100, 300, 100);
			document.dispatchEvent(new Event("selectionchange"));
			await nextFrame();
			expect(input.scrollLeft).toBe(100);
			expect(input.hasAttribute("data-text-overflow")).toBe(true);
		});

		test("fades any text field, and leaves alone what is not one or opts out", async () => {
			const plain = document.createElement("input");
			const checkbox = document.createElement("input");
			checkbox.type = "checkbox";
			const framed = document.createElement("input");
			framed.className = "text-fade-none";
			for (const field of [plain, checkbox, framed]) {
				setWidths(field, 300, 100);
				document.body.append(field);
			}
			await flushMutations();
			await nextFrame();
			expect(plain.hasAttribute("data-text-overflow")).toBe(true);
			expect(checkbox.hasAttribute("data-text-overflow")).toBe(false);
			expect(framed.hasAttribute("data-text-overflow")).toBe(false);
		});

		test("does not run the fade on past the input's box", () => {
			expect(input.hasAttribute("data-text-fade-reach")).toBe(false);
		});
	});

	describe("textarea", () => {
		let textarea: HTMLTextAreaElement;

		const setScroll = (scrollTop: number, scrollHeight: number, clientHeight: number) => {
			Object.defineProperty(textarea, "scrollHeight", { configurable: true, value: scrollHeight });
			Object.defineProperty(textarea, "clientHeight", { configurable: true, value: clientHeight });
			textarea.scrollTop = scrollTop;
			textarea.style.paddingBottom = "8px";
		};

		const scrollEvent = async () => {
			textarea.dispatchEvent(new Event("scroll"));
			await nextFrame();
		};

		beforeEach(async () => {
			const frame = document.createElement("div");
			frame.setAttribute("data-textarea-frame", "");
			textarea = document.createElement("textarea");
			setScroll(0, 300, 100);
			frame.append(textarea);
			document.body.append(frame);
			await flushMutations();
			await nextFrame();
		});

		test("fades the end of text that runs on below", () => {
			expect(textarea.hasAttribute("data-text-overflow")).toBe(true);
			expect(textarea.hasAttribute("data-text-scrolled")).toBe(false);
		});

		test("fades both ends in the middle of the text", async () => {
			setScroll(100, 300, 100);
			await scrollEvent();
			expect(textarea.hasAttribute("data-text-overflow")).toBe(true);
			expect(textarea.hasAttribute("data-text-scrolled")).toBe(true);
		});

		test("does not fade the end once only its empty padding is hidden", async () => {
			setScroll(194, 300, 100);
			await scrollEvent();
			expect(textarea.hasAttribute("data-text-overflow")).toBe(false);
			expect(textarea.hasAttribute("data-text-scrolled")).toBe(true);
		});

		test("does not fade text that fits", async () => {
			setScroll(0, 100, 100);
			await scrollEvent();
			expect(textarea.hasAttribute("data-text-overflow")).toBe(false);
			expect(textarea.hasAttribute("data-text-scrolled")).toBe(false);
		});

		test("scrolls on to the end when the caret is after the last character", async () => {
			textarea.value = "a long value";
			textarea.focus();
			textarea.setSelectionRange(textarea.value.length, textarea.value.length);
			setScroll(150, 300, 100);
			document.dispatchEvent(new Event("selectionchange"));
			await nextFrame();
			expect(textarea.scrollTop).toBe(200);
			expect(textarea.hasAttribute("data-text-overflow")).toBe(false);
		});
	});
});
