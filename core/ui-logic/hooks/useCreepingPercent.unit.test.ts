import { act, renderHook } from "@testing-library/react";
import { type CreepMode, useCreepingPercent } from "./useCreepingPercent";

const mount = (target: number, mode: CreepMode) =>
	renderHook(({ target, mode }) => useCreepingPercent(target, mode), { initialProps: { target, mode } });

describe("useCreepingPercent", () => {
	beforeEach(() => jest.useFakeTimers());
	afterEach(() => jest.useRealTimers());

	it("creeps towards the end of the stage and never reaches it", () => {
		const { result } = mount(10, "creep");

		act(() => jest.advanceTimersByTime(1000));
		const afterOneTick = result.current;
		act(() => jest.advanceTimersByTime(60_000));

		expect(afterOneTick).toBeGreaterThan(10);
		expect(result.current).toBeGreaterThan(afterOneTick);
		expect(result.current).toBeLessThan(90);
	});

	it("does not go back when the reported percent is below the crept one", () => {
		const { result, rerender } = mount(10, "creep");
		act(() => jest.advanceTimersByTime(5000));
		const crept = result.current;

		rerender({ target: 12, mode: "creep" });

		expect(result.current).toBeGreaterThanOrEqual(crept);
	});

	it("keeps creeping forward when a later stage reports a lower percent", () => {
		const { result, rerender } = mount(28, "creep");
		act(() => jest.advanceTimersByTime(1000));
		const before = result.current;

		rerender({ target: 5, mode: "creep" });
		act(() => jest.advanceTimersByTime(3000));

		expect(result.current).toBeGreaterThan(before);
		expect(result.current).toBeLessThan(90);
	});

	it("takes a reported percent above the crept one at once", () => {
		const { result, rerender } = mount(10, "creep");

		rerender({ target: 70, mode: "creep" });

		expect(result.current).toBe(70);
	});

	it("freezes on hold and follows the target exactly otherwise", () => {
		const { result, rerender } = mount(40, "creep");
		act(() => jest.advanceTimersByTime(3000));
		const crept = result.current;

		rerender({ target: 40, mode: "hold" });
		act(() => jest.advanceTimersByTime(10_000));
		expect(result.current).toBe(crept);

		rerender({ target: 100, mode: "exact" });
		expect(result.current).toBe(100);
	});

	it("steps smoothly to the target on finish over a duration proportional to the remaining distance", () => {
		const { result, rerender } = mount(60, "creep");

		rerender({ target: 100, mode: "finish" });
		expect(result.current).toBe(60);

		act(() => jest.advanceTimersByTime(500));
		expect(result.current).toBeCloseTo(80, 5);

		act(() => jest.advanceTimersByTime(500));
		expect(result.current).toBe(100);
	});

	it("clamps finish duration between min and max bounds", () => {
		const near = mount(92, "creep");
		near.rerender({ target: 100, mode: "finish" });
		act(() => jest.advanceTimersByTime(150));
		expect(near.result.current).toBeCloseTo(96, 5);
		act(() => jest.advanceTimersByTime(150));
		expect(near.result.current).toBe(100);

		const far = mount(10, "creep");
		far.rerender({ target: 100, mode: "finish" });
		act(() => jest.advanceTimersByTime(750));
		expect(far.result.current).toBeCloseTo(55, 5);
		act(() => jest.advanceTimersByTime(750));
		expect(far.result.current).toBe(100);
	});

	it("finishes immediately when already at or above the target", () => {
		const { result, rerender } = mount(100, "creep");

		rerender({ target: 100, mode: "finish" });
		expect(result.current).toBe(100);
	});
});
