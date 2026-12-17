import { createAttemptClock } from "./attemptClock";

describe("server anchored attempt clock", () => {
	beforeEach(() => jest.useFakeTimers());
	afterEach(() => jest.useRealTimers());
	test("uses monotonic elapsed time despite wall clock skew and missed ticks", () => {
		const clock = createAttemptClock();
		clock.anchor({ remainingSeconds: 90, timeLimitSeconds: 120 }, performance.now());
		jest.setSystemTime(new Date("2040-01-01"));
		clock.tick();
		expect(clock.store.getState().remainingSeconds).toBe(90);
		jest.advanceTimersByTime(35500);
		clock.tick();
		expect(clock.store.getState()).toMatchObject({
			remainingSeconds: 55,
			totalSeconds: 120,
			lastMinute: true,
			expired: false,
		});
		jest.advanceTimersByTime(90000);
		clock.tick();
		expect(clock.store.getState()).toMatchObject({ remainingSeconds: 0, expired: true, progress: 0 });
	});
	test("clamps progress and only notifies when a displayed second changes", () => {
		const clock = createAttemptClock();
		clock.anchor({ remainingSeconds: 200, timeLimitSeconds: 120 }, performance.now());
		expect(clock.store.getState().progress).toBe(1);
		const notify = jest.fn();
		clock.store.subscribe(notify);
		clock.tick();
		jest.advanceTimersByTime(100);
		clock.tick();
		expect(notify).not.toHaveBeenCalled();
		clock.anchor({ remainingSeconds: 12, timeLimitSeconds: 60 }, performance.now());
		expect(clock.store.getState()).toMatchObject({ remainingSeconds: 12, totalSeconds: 60, progress: 0.2 });
		clock.clear();
		expect(clock.store.getState()).toMatchObject({ remainingSeconds: 0, totalSeconds: 0, expired: false });
	});
});
