import { act, render } from "@testing-library/react";
import { useHistoryAvailabilityStore } from "../HistoryAvailabilityStore";
import useSwipeNavigation from "./useSwipeNavigation";

type TauriListener = (event: { payload: unknown }) => void;
const mockTauriListeners = new Map<string, Set<TauriListener>>();

// Tauri IPC is not available in jsdom: the webview window and the history command are replaced at that boundary.
jest.mock("@tauri-apps/api/webviewWindow", () => ({
	getCurrentWebviewWindow: () => ({
		listen: (event: string, listener: TauriListener) => {
			const listeners = mockTauriListeners.get(event) ?? new Set<TauriListener>();
			listeners.add(listener);
			mockTauriListeners.set(event, listeners);
			return Promise.resolve(() => listeners.delete(listener));
		},
	}),
}));
jest.mock("../window/commands", () => ({ historyBackForwardCanGo: jest.fn() }));

const Harness = () => {
	const { backRef, forwardRef } = useSwipeNavigation();
	return (
		<>
			<div data-testid="back" ref={backRef} />
			<div data-testid="forward" ref={forwardRef} />
		</>
	);
};

const setHistory = (canGoBack: boolean, canGoForward: boolean) => {
	useHistoryAvailabilityStore.setState({ canGoBack, canGoForward });
};

const trackpad = (phase: "began" | "ended") => {
	act(() => {
		for (const listener of mockTauriListeners.get("trackpad-scroll") ?? []) listener({ payload: phase });
		jest.advanceTimersByTime(16);
	});
};

const wheel = (deltaX: number, times: number, target: EventTarget = window, init: WheelEventInit = {}) => {
	act(() => {
		for (let i = 0; i < times; i++)
			target.dispatchEvent(new WheelEvent("wheel", { deltaX, bubbles: true, cancelable: true, ...init }));
		jest.advanceTimersByTime(16);
	});
};

const swipe = (deltaX: number, times: number, target?: EventTarget, init?: WheelEventInit) => {
	trackpad("began");
	wheel(deltaX, times, target, init);
	trackpad("ended");
};

describe("useSwipeNavigation", () => {
	let back: jest.SpyInstance;
	let forward: jest.SpyInstance;

	beforeEach(() => {
		jest.useFakeTimers();
		setHistory(true, true);
		back = jest.spyOn(window.history, "back").mockImplementation(() => {});
		forward = jest.spyOn(window.history, "forward").mockImplementation(() => {});
	});

	afterEach(() => {
		jest.useRealTimers();
		jest.restoreAllMocks();
		mockTauriListeners.clear();
		document.body.innerHTML = "";
	});

	it("moves the back arrow with the swipe and arms it at the threshold", () => {
		const { getByTestId } = render(<Harness />);
		const arrow = getByTestId("back");

		trackpad("began");
		wheel(-10, 6);
		expect(arrow.dataset.state).toBe("tracking");
		expect(arrow.dataset.armed).toBe("false");
		expect(arrow.style.getPropertyValue("--swipe-progress")).toBe("0.5");

		wheel(-10, 6);
		expect(arrow.dataset.armed).toBe("true");
		expect(getByTestId("forward").dataset.state).toBeUndefined();
	});

	it("keeps the swipe going while the fingers rest on the trackpad", () => {
		const { getByTestId } = render(<Harness />);
		const arrow = getByTestId("back");

		trackpad("began");
		wheel(-10, 6);
		act(() => jest.advanceTimersByTime(2000));
		expect(arrow.dataset.state).toBe("tracking");

		wheel(-10, 6);
		trackpad("ended");
		expect(back).toHaveBeenCalledTimes(1);
	});

	it("navigates back when the fingers lift past the threshold", () => {
		const { getByTestId } = render(<Harness />);

		trackpad("began");
		wheel(-10, 12);
		expect(back).not.toHaveBeenCalled();
		trackpad("ended");

		expect(back).toHaveBeenCalledTimes(1);
		expect(getByTestId("back").dataset.state).toBe("committed");
	});

	it("hides the arrow without navigating when the fingers lift early", () => {
		const { getByTestId } = render(<Harness />);
		const arrow = getByTestId("back");

		swipe(-10, 6);

		expect(back).not.toHaveBeenCalled();
		expect(arrow.dataset.state).toBe("cancelled");
		expect(arrow.style.getPropertyValue("--swipe-progress")).toBe("0");
	});

	it("navigates forward with the forward arrow for a positive swipe", () => {
		const { getByTestId } = render(<Harness />);

		swipe(10, 12);

		expect(forward).toHaveBeenCalledTimes(1);
		expect(back).not.toHaveBeenCalled();
		expect(getByTestId("forward").dataset.state).toBe("committed");
	});

	it("stays hidden when history has nothing to go back to", () => {
		setHistory(false, true);
		const { getByTestId } = render(<Harness />);

		swipe(-10, 12);

		expect(back).not.toHaveBeenCalled();
		expect(getByTestId("back").dataset.state).toBeUndefined();
	});

	it("ignores pinch-zoom wheel events", () => {
		const { getByTestId } = render(<Harness />);

		swipe(-10, 12, window, { ctrlKey: true });

		expect(back).not.toHaveBeenCalled();
		expect(getByTestId("back").dataset.state).toBeUndefined();
	});

	it("ignores wheel scrolling that is not a trackpad gesture", () => {
		const { getByTestId } = render(<Harness />);

		wheel(-10, 12, window, { shiftKey: true });
		act(() => jest.advanceTimersByTime(500));

		expect(back).not.toHaveBeenCalled();
		expect(getByTestId("back").dataset.state).toBeUndefined();
	});

	it("ignores wheel events the page already handled", () => {
		render(<Harness />);
		const handled = document.createElement("div");
		handled.addEventListener("wheel", (event) => event.preventDefault());
		document.body.append(handled);

		swipe(-10, 12, handled);

		expect(back).not.toHaveBeenCalled();
	});

	it("lets a horizontally scrolled block scroll instead of navigating", () => {
		render(<Harness />);
		const table = document.createElement("div");
		table.style.overflowX = "auto";
		Object.defineProperty(table, "scrollWidth", { value: 500 });
		Object.defineProperty(table, "clientWidth", { value: 200 });
		table.scrollLeft = 50;
		document.body.append(table);

		swipe(-10, 12, table);

		expect(back).not.toHaveBeenCalled();
	});

	it("stops reacting to swipes after unmount", () => {
		const { unmount } = render(<Harness />);
		unmount();

		swipe(-10, 12);

		expect(back).not.toHaveBeenCalled();
	});
});
