import { cleanup, renderHook } from "@testing-library/react";
import type { MutableRefObject } from "react";
import { useToolbarViewport } from "./useToolbarViewport";

jest.mock("@core-ui/hooks/usePlatform", () => ({ usePlatform: () => ({ isStatic: false, isStaticCli: false }) }));
// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
jest.mock("@core-ui/ContextServices/isMobileService", () => ({ __esModule: true, default: { value: true } }));

const KEYBOARD_HEIGHT = 300;

describe("useToolbarViewport without the VirtualKeyboard API (Safari)", () => {
	let frames: FrameRequestCallback[];
	const originalRaf = window.requestAnimationFrame;

	beforeEach(() => {
		frames = [];
		window.requestAnimationFrame = (callback) => {
			frames.push(callback);
			return frames.length;
		};
		const viewport = Object.assign(new EventTarget(), { height: window.innerHeight - KEYBOARD_HEIGHT });
		Object.defineProperty(window, "visualViewport", { value: viewport, configurable: true });
	});

	afterEach(() => {
		cleanup();
		window.requestAnimationFrame = originalRaf;
		Object.defineProperty(window, "visualViewport", { value: undefined, configurable: true });
		document.documentElement.style.removeProperty("--keyboard-height");
	});

	const runFrames = () => frames.splice(0).forEach((frame) => frame(0));

	it("does not throw on a viewport scroll while the toolbar is not rendered", () => {
		renderHook(() => useToolbarViewport());

		window.visualViewport.dispatchEvent(new Event("scroll"));

		expect(runFrames).not.toThrow();
		expect(document.documentElement.style.getPropertyValue("--keyboard-height")).toBe(`${KEYBOARD_HEIGHT}px`);
	});

	it("moves the toolbar rendered after the hook mounted", () => {
		const { result } = renderHook(() => useToolbarViewport());
		const toolbar = document.createElement("div");
		(result.current as MutableRefObject<HTMLDivElement>).current = toolbar;

		window.visualViewport.dispatchEvent(new Event("resize"));
		runFrames();

		expect(toolbar.style.transform).toBe(`translateY(-${KEYBOARD_HEIGHT}px)`);
	});
});
