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
});
