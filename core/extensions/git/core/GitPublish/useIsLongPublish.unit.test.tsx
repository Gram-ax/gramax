import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import useIsLongPublish, { PUBLISH_PROGRESS_DELAY_MS, PublishProgressDelayContext } from "./useIsLongPublish";

const pass = (ms: number) => act(() => jest.advanceTimersByTime(ms));

const mount = (isGoing: boolean) =>
	renderHook(({ going }) => useIsLongPublish(going), { initialProps: { going: isGoing } });

describe("useIsLongPublish", () => {
	beforeEach(() => jest.useFakeTimers());
	afterEach(() => jest.useRealTimers());

	it("is not long while nothing is published, however much time passes", () => {
		const { result } = mount(false);

		pass(60_000);

		expect(result.current).toBe(false);
	});

	it("is not long until the publish has been going for the whole delay", () => {
		const { result } = mount(true);

		pass(PUBLISH_PROGRESS_DELAY_MS - 1);

		expect(result.current).toBe(false);
	});

	it("is long once the publish has been going for the delay, and stays so while it goes", () => {
		const { result } = mount(true);

		pass(PUBLISH_PROGRESS_DELAY_MS);
		expect(result.current).toBe(true);

		pass(60_000);
		expect(result.current).toBe(true);
	});

	it("counts from the moment the publish is first seen going", () => {
		const { result, rerender } = mount(false);
		pass(4000);

		rerender({ going: true });
		pass(PUBLISH_PROGRESS_DELAY_MS - 1);
		expect(result.current).toBe(false);

		pass(1);
		expect(result.current).toBe(true);
	});

	it("never becomes long for a publish that ends before the delay", () => {
		const { result, rerender } = mount(true);
		pass(PUBLISH_PROGRESS_DELAY_MS - 100);

		rerender({ going: false });
		pass(60_000);

		expect(result.current).toBe(false);
		expect(jest.getTimerCount()).toBe(0);
	});

	it("does not restart the count when the publish goes on through a retry", () => {
		const { result, rerender } = mount(true);
		pass(3000);

		rerender({ going: true });
		pass(PUBLISH_PROGRESS_DELAY_MS - 3000 - 1);
		expect(result.current).toBe(false);

		rerender({ going: true });
		pass(1);
		expect(result.current).toBe(true);
	});

	it("stops being long as soon as the publish ends, and counts the next one from zero", () => {
		const { result, rerender } = mount(true);
		pass(PUBLISH_PROGRESS_DELAY_MS);

		rerender({ going: false });
		expect(result.current).toBe(false);

		rerender({ going: true });
		expect(result.current).toBe(false);
		pass(PUBLISH_PROGRESS_DELAY_MS - 1);
		expect(result.current).toBe(false);
		pass(1);
		expect(result.current).toBe(true);
	});

	it("clears its timer when it is unmounted mid-count", () => {
		const { unmount } = mount(true);
		pass(1000);
		expect(jest.getTimerCount()).toBe(1);

		unmount();

		expect(jest.getTimerCount()).toBe(0);
	});

	it("takes the delay of the context it is rendered in", () => {
		const wrapper = ({ children }: { children: ReactNode }) => (
			<PublishProgressDelayContext.Provider value={200}>{children}</PublishProgressDelayContext.Provider>
		);
		const { result } = renderHook(() => useIsLongPublish(true), { wrapper });

		pass(199);
		expect(result.current).toBe(false);

		pass(1);
		expect(result.current).toBe(true);
	});
});
