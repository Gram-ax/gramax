import { createScrollGuardStore } from "@ext/agent/components/hooks/scrollGuardStore";
import type { ChatScroller } from "@ext/agent/components/hooks/useChatScroller";
import { useStickToBottom } from "@ext/agent/components/hooks/useStickToBottom";
import { act, render } from "@testing-library/react";
import { useRef } from "react";

const createMockScroller = (initialScrollHeight: number, connected = true) => {
	let scrollHeight = initialScrollHeight;
	const root = document.createElement("div");
	if (connected) document.body.appendChild(root);
	Object.defineProperty(root, "scrollHeight", {
		configurable: true,
		get: () => scrollHeight,
	});

	const scroller: ChatScroller = {
		rootRef: { current: root },
		isUserScrolledUp: { current: false },
		scrollTo: jest.fn(),
		scrollToEnd: jest.fn(),
	};

	return {
		root,
		scroller,
		setScrollHeight: (next: number) => {
			scrollHeight = next;
		},
	};
};

describe("useStickToBottom", () => {
	let rafCallbacks: FrameRequestCallback[];
	let resizeCallbacks: ResizeObserverCallback[];
	let originalRaf: typeof window.requestAnimationFrame;
	let originalCancelRaf: typeof window.cancelAnimationFrame;
	let originalResizeObserver: typeof globalThis.ResizeObserver;
	let mountedRoots: HTMLElement[];

	beforeEach(() => {
		rafCallbacks = [];
		resizeCallbacks = [];
		mountedRoots = [];
		originalRaf = window.requestAnimationFrame;
		originalCancelRaf = window.cancelAnimationFrame;
		originalResizeObserver = globalThis.ResizeObserver;
		window.requestAnimationFrame = jest.fn((cb: FrameRequestCallback) => {
			rafCallbacks.push(cb);
			return rafCallbacks.length;
		});
		window.cancelAnimationFrame = jest.fn();
		globalThis.ResizeObserver = jest.fn((cb: ResizeObserverCallback) => {
			resizeCallbacks.push(cb);
			return {
				observe: jest.fn(),
				unobserve: jest.fn(),
				disconnect: jest.fn(),
			};
		}) as unknown as typeof ResizeObserver;
	});

	afterEach(() => {
		for (const root of mountedRoots) root.remove();
		window.requestAnimationFrame = originalRaf;
		window.cancelAnimationFrame = originalCancelRaf;
		globalThis.ResizeObserver = originalResizeObserver;
	});

	const createTrackedScroller = (initialScrollHeight: number, connected = true) => {
		const mock = createMockScroller(initialScrollHeight, connected);
		mountedRoots.push(mock.root);
		return mock;
	};

	const triggerResize = () => {
		for (const cb of resizeCallbacks) cb([], {} as ResizeObserver);
	};

	const flushRaf = async () => {
		await act(async () => {
			await Promise.resolve();
			const pending = rafCallbacks.splice(0);
			for (const cb of pending) cb(0);
		});
	};

	const renderHarness = (scroller: ChatScroller) => {
		const scrollGuardStore = createScrollGuardStore();
		let innerEl: HTMLDivElement | null = null;

		const Harness = () => {
			const innerRef = useRef<HTMLDivElement>(null);
			useStickToBottom(scroller, innerRef, scrollGuardStore, "s1", "u1");
			return (
				<div
					ref={(el) => {
						innerRef.current = el;
						innerEl = el;
					}}
				/>
			);
		};

		render(<Harness />);
		return () => innerEl as HTMLDivElement;
	};

	it("does not scroll when a DOM mutation does not increase scrollHeight", async () => {
		const { scroller } = createTrackedScroller(500);
		const getInner = renderHarness(scroller);

		getInner().appendChild(document.createElement("svg"));
		await flushRaf();

		expect(scroller.scrollToEnd).not.toHaveBeenCalled();
	});

	it("scrolls to bottom when a DOM mutation increases scrollHeight", async () => {
		const { scroller, setScrollHeight } = createTrackedScroller(500);
		const getInner = renderHarness(scroller);

		setScrollHeight(620);
		getInner().appendChild(document.createElement("p"));
		await flushRaf();

		expect(scroller.scrollToEnd).toHaveBeenCalledWith("instant");
	});

	it("does not scroll when the user is scrolled up", async () => {
		const { scroller, setScrollHeight } = createTrackedScroller(500);
		scroller.isUserScrolledUp.current = true;
		const getInner = renderHarness(scroller);

		setScrollHeight(620);
		getInner().appendChild(document.createElement("p"));
		await flushRaf();

		expect(scroller.scrollToEnd).not.toHaveBeenCalled();
	});

	it("does not scroll on first mutation after attaching a previously detached root", async () => {
		const { root, scroller, setScrollHeight } = createTrackedScroller(0, false);
		const getInner = renderHarness(scroller);

		document.body.appendChild(root);
		setScrollHeight(500);
		getInner().appendChild(document.createElement("svg"));
		await flushRaf();

		expect(scroller.scrollToEnd).not.toHaveBeenCalled();

		setScrollHeight(620);
		getInner().appendChild(document.createElement("p"));
		await flushRaf();

		expect(scroller.scrollToEnd).toHaveBeenCalledWith("instant");
	});

	it("does not scroll after detaching, mutating while hidden, and reattaching root", async () => {
		const { root, scroller, setScrollHeight } = createTrackedScroller(500);
		const getInner = renderHarness(scroller);

		root.remove();
		setScrollHeight(0);
		getInner().appendChild(document.createElement("span"));
		await flushRaf();

		document.body.appendChild(root);
		setScrollHeight(500);
		getInner().appendChild(document.createElement("svg"));
		await flushRaf();

		expect(scroller.scrollToEnd).not.toHaveBeenCalled();
	});

	it("syncs baseline on ResizeObserver without scrolling", async () => {
		const { scroller, setScrollHeight } = createTrackedScroller(500);
		const getInner = renderHarness(scroller);

		setScrollHeight(620);
		triggerResize();

		getInner().appendChild(document.createElement("svg"));
		await flushRaf();

		expect(scroller.scrollToEnd).not.toHaveBeenCalled();
	});
});
