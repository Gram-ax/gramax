import {
	getCheckSchedule,
	markUpdateCheck,
	shouldCheckOnLaunch,
	UpdateCheckFrequency,
} from "@ext/settings/logic/updateCheckPolicy";

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const NOW = new Date("2026-09-18T12:00:00Z").getTime();

const lastCheckAgo = (ms: number) => {
	jest.setSystemTime(NOW - ms);
	markUpdateCheck();
	jest.setSystemTime(NOW);
};

describe("updateCheckPolicy", () => {
	beforeEach(() => {
		jest.useFakeTimers();
		jest.setSystemTime(NOW);
		localStorage.clear();
	});

	afterEach(() => {
		jest.useRealTimers();
	});

	describe("shouldCheckOnLaunch", () => {
		it.each([UpdateCheckFrequency.EveryLaunch, UpdateCheckFrequency.Weekly])(
			"checks on launch for %s",
			(frequency) => {
				expect(shouldCheckOnLaunch(frequency)).toBe(true);
			},
		);

		it.each([UpdateCheckFrequency.TwiceDaily, UpdateCheckFrequency.Daily, UpdateCheckFrequency.Never])(
			"leaves the launch check to the timer or skips it for %s",
			(frequency) => {
				expect(shouldCheckOnLaunch(frequency)).toBe(false);
			},
		);

		it("skips the launch check when another window has just checked", () => {
			lastCheckAgo(5 * MINUTE);
			expect(shouldCheckOnLaunch(UpdateCheckFrequency.EveryLaunch)).toBe(false);
		});

		it("checks on launch once the previous check is older than the dedup window", () => {
			lastCheckAgo(20 * MINUTE);
			expect(shouldCheckOnLaunch(UpdateCheckFrequency.EveryLaunch)).toBe(true);
		});

		it("checks on launch for weekly only once a week has passed since the last check", () => {
			lastCheckAgo(7 * DAY - MINUTE);
			expect(shouldCheckOnLaunch(UpdateCheckFrequency.Weekly)).toBe(false);

			lastCheckAgo(7 * DAY + MINUTE);
			expect(shouldCheckOnLaunch(UpdateCheckFrequency.Weekly)).toBe(true);
		});

		it("treats an unknown stored value as every launch", () => {
			expect(shouldCheckOnLaunch("monthly" as UpdateCheckFrequency)).toBe(true);
		});

		it("checks when the last check is stamped in the future", () => {
			lastCheckAgo(-30 * DAY);
			expect(shouldCheckOnLaunch(UpdateCheckFrequency.Weekly)).toBe(true);
		});
	});

	describe("getCheckSchedule", () => {
		it.each([
			[UpdateCheckFrequency.EveryLaunch, { enabled: true, periodMs: null }],
			[UpdateCheckFrequency.TwiceDaily, { enabled: true, periodMs: 12 * HOUR }],
			[UpdateCheckFrequency.Daily, { enabled: true, periodMs: DAY }],
			[UpdateCheckFrequency.Weekly, { enabled: true, periodMs: null }],
			[UpdateCheckFrequency.Never, { enabled: false, periodMs: null }],
			["monthly" as UpdateCheckFrequency, { enabled: true, periodMs: null }],
		])("schedules %s as %p", (frequency, schedule) => {
			expect(getCheckSchedule(frequency)).toEqual(schedule);
		});
	});
});
