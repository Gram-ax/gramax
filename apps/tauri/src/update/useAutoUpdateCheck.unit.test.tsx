import { cachedSettingsStore } from "@ext/settings/logic/cachedSettingsStore";
import { markUpdateCheck, UpdateCheckFrequency } from "@ext/settings/logic/updateCheckPolicy";
import { act, render } from "@testing-library/react";
import { updateCheck, updateScheduleSet } from "../window/commands";
import useAutoUpdateCheck from "./useAutoUpdateCheck";

// Tauri IPC is not available in jsdom: the update commands are replaced at that boundary.
jest.mock("../window/commands", () => ({ updateCheck: jest.fn(), updateScheduleSet: jest.fn() }));

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

const NOW = new Date("2026-09-18T12:00:00Z").getTime();

const Harness = () => {
	useAutoUpdateCheck();
	return null;
};

const setFrequency = (frequency: UpdateCheckFrequency) => {
	act(() => {
		cachedSettingsStore.getState().set("updates.check-frequency", frequency);
	});
};

const setOnline = (online: boolean) => {
	jest.spyOn(window.navigator, "onLine", "get").mockReturnValue(online);
};

const goOnline = () => {
	setOnline(true);
	act(() => {
		window.dispatchEvent(new Event("online"));
	});
};

describe("useAutoUpdateCheck", () => {
	const check = updateCheck as jest.MockedFunction<typeof updateCheck>;
	const scheduleSet = updateScheduleSet as jest.MockedFunction<typeof updateScheduleSet>;

	beforeEach(() => {
		jest.useFakeTimers();
		jest.setSystemTime(NOW);
		localStorage.clear();
		check.mockReset().mockResolvedValue("up-to-date");
		scheduleSet.mockReset().mockResolvedValue();
		setOnline(true);
	});

	afterEach(() => {
		jest.useRealTimers();
		jest.restoreAllMocks();
		setFrequency(UpdateCheckFrequency.EveryLaunch);
	});

	describe("launch check", () => {
		it("checks on launch for every launch", () => {
			setFrequency(UpdateCheckFrequency.EveryLaunch);
			render(<Harness />);
			expect(check).toHaveBeenCalledTimes(1);
		});

		it.each([UpdateCheckFrequency.TwiceDaily, UpdateCheckFrequency.Daily, UpdateCheckFrequency.Never])(
			"makes no launch check of its own for %s",
			(frequency) => {
				setFrequency(frequency);
				render(<Harness />);
				expect(check).not.toHaveBeenCalled();
			},
		);

		it("checks weekly only when the last check is a week old", () => {
			setFrequency(UpdateCheckFrequency.Weekly);
			jest.setSystemTime(NOW - 3 * DAY);
			markUpdateCheck();
			jest.setSystemTime(NOW);

			render(<Harness />);
			expect(check).not.toHaveBeenCalled();
		});

		it("does not repeat a check another window has just made", () => {
			setFrequency(UpdateCheckFrequency.EveryLaunch);
			markUpdateCheck();
			render(<Harness />);
			expect(check).not.toHaveBeenCalled();
		});

		it("runs the launch check once the network comes up", () => {
			setFrequency(UpdateCheckFrequency.EveryLaunch);
			setOnline(false);
			render(<Harness />);
			expect(check).not.toHaveBeenCalled();

			goOnline();
			expect(check).toHaveBeenCalledTimes(1);

			goOnline();
			expect(check).toHaveBeenCalledTimes(1);
		});

		it("drops the pending launch check on unmount", () => {
			setOnline(false);
			const { unmount } = render(<Harness />);
			unmount();

			goOnline();
			expect(check).not.toHaveBeenCalled();
		});
	});

	describe("timer schedule", () => {
		it("hands the Rust timer the schedule of the current frequency", () => {
			setFrequency(UpdateCheckFrequency.TwiceDaily);
			render(<Harness />);
			expect(scheduleSet).toHaveBeenCalledTimes(1);
			expect(scheduleSet).toHaveBeenLastCalledWith({ enabled: true, periodMs: 12 * HOUR });
		});

		it("hands the timer a new schedule when the frequency changes", () => {
			setFrequency(UpdateCheckFrequency.EveryLaunch);
			render(<Harness />);

			setFrequency(UpdateCheckFrequency.Never);
			expect(scheduleSet).toHaveBeenCalledTimes(2);
			expect(scheduleSet).toHaveBeenLastCalledWith({ enabled: false, periodMs: null });
		});

		it("leaves the timer alone when another setting changes", () => {
			render(<Harness />);

			act(() => {
				cachedSettingsStore.getState().set("logging.console", true);
			});
			expect(scheduleSet).toHaveBeenCalledTimes(1);
		});

		it("stops following the setting after unmount", () => {
			const { unmount } = render(<Harness />);
			unmount();

			setFrequency(UpdateCheckFrequency.Daily);
			expect(scheduleSet).toHaveBeenCalledTimes(1);
		});
	});
});
