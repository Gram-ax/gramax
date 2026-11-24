import { act, renderHook } from "@testing-library/react";
import { useRetryCountdown } from "./useRetryCountdown";

describe("useRetryCountdown", () => {
	beforeEach(() => jest.useFakeTimers());
	afterEach(() => jest.useRealTimers());

	test("counts down to zero and stops", () => {
		const { result } = renderHook(() => useRetryCountdown(3, Date.now()));
		expect(result.current).toBe(3);

		act(() => jest.advanceTimersByTime(1000));
		expect(result.current).toBe(2);

		for (let second = 0; second < 5; second++) act(() => jest.advanceTimersByTime(1000));
		expect(result.current).toBe(0);
	});

	test("stays at zero without a cooldown", () => {
		const { result } = renderHook(() => useRetryCountdown(0, Date.now()));
		act(() => jest.advanceTimersByTime(2000));
		expect(result.current).toBe(0);
	});

	test("counts from when the error happened, not from the mount", () => {
		expect(renderHook(() => useRetryCountdown(60, Date.now() - 3_600_000)).result.current).toBe(0);
		expect(renderHook(() => useRetryCountdown(60, Date.now() - 45_000)).result.current).toBe(15);
	});

	test("never waits longer than the cooldown when the server clock is ahead", () => {
		expect(renderHook(() => useRetryCountdown(60, Date.now() + 300_000)).result.current).toBe(60);
	});
});
