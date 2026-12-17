import { fromWallClock, offsetLabel, toWallClock } from "@core-ui/utils/dateUtils";

describe("wall clock of a zone", () => {
	it("reads and names a moment on another zone's clock, whatever the browser's", () => {
		const moment = new Date("2026-12-20T04:00:00.000Z");
		expect(toWallClock(moment, "Asia/Yekaterinburg")).toEqual({ date: "2026-12-20", time: "09:00" });
		expect(fromWallClock("2026-12-20", "09:00", "Asia/Yekaterinburg")).toEqual(moment);
	});

	it("takes the offset of the chosen day across a clock change", () => {
		expect(fromWallClock("2026-03-28", "09:00", "Europe/Berlin")).toEqual(new Date("2026-03-28T08:00:00.000Z"));
		expect(fromWallClock("2026-03-30", "09:00", "Europe/Berlin")).toEqual(new Date("2026-03-30T07:00:00.000Z"));
	});

	it("names no moment while the date or the time is empty", () => {
		expect(fromWallClock("", "09:00", "UTC")).toBeNull();
		expect(fromWallClock("2026-12-20", "", "UTC")).toBeNull();
	});

	it.each([
		[180, "UTC+3"],
		[330, "UTC+5:30"],
		[-240, "UTC-4"],
		[0, "UTC"],
	])("names the offset %i as %s", (minutes, label) => {
		expect(offsetLabel(minutes)).toBe(label);
	});
});
