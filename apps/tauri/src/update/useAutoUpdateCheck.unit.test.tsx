import { cachedSettingsStore } from "@ext/settings/logic/cachedSettingsStore";
import { UpdateCheckFrequency } from "@ext/settings/logic/updateCheckPolicy";
import { act, render } from "@testing-library/react";
import { updateCheck, updateScheduleSet } from "../window/commands";
import useAutoUpdateCheck from "./useAutoUpdateCheck";

// Tauri IPC is not available in jsdom: the update commands are replaced at that boundary.
jest.mock("../window/commands", () => ({ updateCheck: jest.fn(), updateScheduleSet: jest.fn() }));

const HOUR = 60 * 60 * 1000;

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

	const ALL_FREQUENCIES = Object.values(UpdateCheckFrequency);

	describe("launch check", () => {
		it.each(ALL_FREQUENCIES)("leaves the launch check to the Rust timer when the setting is %s", (frequency) => {
			setFrequency(frequency);
			render(<Harness />);
			expect(check).not.toHaveBeenCalled();
		});
	});

	describe("timer schedule", () => {
		it.each(ALL_FREQUENCIES)("hands the Rust timer the 12-hour schedule when the setting is %s", (frequency) => {
			setFrequency(frequency);
			render(<Harness />);
			expect(scheduleSet).toHaveBeenCalledTimes(1);
			expect(scheduleSet).toHaveBeenLastCalledWith({ enabled: true, periodMs: 12 * HOUR });
		});

		it("keeps the schedule when the frequency setting changes", () => {
			setFrequency(UpdateCheckFrequency.EveryLaunch);
			render(<Harness />);

			setFrequency(UpdateCheckFrequency.Never);
			expect(scheduleSet).toHaveBeenCalledTimes(1);
		});

		it("leaves the timer alone when another setting changes", () => {
			render(<Harness />);

			act(() => {
				cachedSettingsStore.getState().set("logging.console", true);
			});
			expect(scheduleSet).toHaveBeenCalledTimes(1);
		});
	});
});
