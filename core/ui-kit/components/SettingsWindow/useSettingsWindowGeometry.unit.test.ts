/**
 * @jest-environment jsdom
 */
import { act, renderHook } from "@testing-library/react";
import type { MouseEvent } from "react";
import { SETTINGS_WINDOW_SIZES } from "./settingsWindowGeometry";
import { useSettingsWindowGeometry, WINDOW_DRAG_HANDLE_ATTRIBUTE } from "./useSettingsWindowGeometry";
import { useSettingsWindowGeometryStore } from "./useSettingsWindowGeometryStore";

const LEFT_GEOMETRY = { size: { width: 620, height: 450 }, position: { x: 5, y: 7 } };

const doubleClickOn = (html: string, selector: string) => {
	const root = document.createElement("div");
	root.innerHTML = html;
	return { target: root.querySelector(selector) } as unknown as MouseEvent;
};

const openLeftWindow = () => {
	useSettingsWindowGeometryStore.getState().setGeometry("regular", LEFT_GEOMETRY);
	return renderHook(() => useSettingsWindowGeometry(true, "regular"));
};

describe("Settings window double click", () => {
	beforeEach(() => {
		window.innerWidth = 1440;
		window.innerHeight = 900;
	});

	it("opens where it was left", () => {
		const { result } = openLeftWindow();

		expect(result.current.size).toEqual(LEFT_GEOMETRY.size);
		expect(result.current.position).toEqual(LEFT_GEOMETRY.position);
	});

	it("on the header returns the window to its default size and place", () => {
		const { result } = openLeftWindow();

		act(() => result.current.resetOnDoubleClick(doubleClickOn(`<p ${WINDOW_DRAG_HANDLE_ATTRIBUTE}>t</p>`, "p")));

		expect(result.current.size).toEqual(SETTINGS_WINDOW_SIZES.regular);
		expect(result.current.position).not.toEqual(LEFT_GEOMETRY.position);
	});

	it("on the header makes the next opening a default one too", () => {
		const { result } = openLeftWindow();

		act(() => result.current.resetOnDoubleClick(doubleClickOn(`<p ${WINDOW_DRAG_HANDLE_ATTRIBUTE}>t</p>`, "p")));

		expect(useSettingsWindowGeometryStore.getState().geometries.regular).toBeUndefined();
	});

	it("on a button in the header changes nothing", () => {
		const { result } = openLeftWindow();
		const html = `<div ${WINDOW_DRAG_HANDLE_ATTRIBUTE}><button>i</button></div>`;

		act(() => result.current.resetOnDoubleClick(doubleClickOn(html, "button")));

		expect(result.current.size).toEqual(LEFT_GEOMETRY.size);
	});

	it("outside the header changes nothing", () => {
		const { result } = openLeftWindow();

		act(() => result.current.resetOnDoubleClick(doubleClickOn("<p>t</p>", "p")));

		expect(result.current.size).toEqual(LEFT_GEOMETRY.size);
	});
});
