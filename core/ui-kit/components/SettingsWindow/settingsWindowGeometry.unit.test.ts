import {
	fitSettingsWindowSize,
	getSettingsWindowHomePosition,
	getSettingsWindowOpeningGeometry,
	SETTINGS_WINDOW_MIN_SIZE,
} from "./settingsWindowGeometry";

const viewport = { width: 1400, height: 900 };

describe("Settings window geometry", () => {
	it("opens at the default size of its kind when nothing is stored", () => {
		expect(getSettingsWindowOpeningGeometry({}, viewport, { width: 1000, height: 700 }).size).toEqual({
			width: 1000,
			height: 700,
		});
	});

	it("keeps a size that fits", () => {
		expect(fitSettingsWindowSize({ width: 900, height: 700 }, viewport)).toEqual({ width: 900, height: 700 });
	});

	it("does not open larger than the screen after the screen got smaller", () => {
		expect(fitSettingsWindowSize({ width: 2000, height: 1500 }, viewport)).toEqual({ width: 1368, height: 868 });
	});

	it("does not open smaller than its minimum", () => {
		expect(fitSettingsWindowSize({ width: 10, height: 10 }, viewport)).toEqual(SETTINGS_WINDOW_MIN_SIZE);
	});

	it("opens where it was left", () => {
		const left = { size: { width: 800, height: 600 }, position: { x: 40, y: 30 } };
		expect(getSettingsWindowOpeningGeometry(left, viewport)).toEqual(left);
	});

	it("opens whole on the screen when it was left outside what is visible now", () => {
		const left = { size: { width: 800, height: 600 }, position: { x: 1300, y: 800 } };
		expect(getSettingsWindowOpeningGeometry(left, viewport).position).toEqual({ x: 600, y: 300 });
	});

	it("opens in its usual place when it was never moved", () => {
		const { position } = getSettingsWindowOpeningGeometry({ size: { width: 700, height: 560 } }, viewport);
		expect(position).toEqual({ x: 350, y: 119 });
	});

	it("opens centered horizontally and at a third of the free height", () => {
		expect(getSettingsWindowHomePosition({ width: 700, height: 560 }, viewport)).toEqual({ x: 350, y: 119 });
	});
});
