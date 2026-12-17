import { act, renderHook } from "@testing-library/react";
import { useNotificationLoading } from "./useNotificationLoading";

describe("notification loading placeholders", () => {
	beforeEach(() => jest.useFakeTimers());
	afterEach(() => jest.useRealTimers());
	const advance = (ms: number) => act(() => jest.advanceTimersByTime(ms));

	test("fast requests show the form without flashing a skeleton", () => {
		const { result, rerender } = renderHook(({ loading }) => useNotificationLoading(loading), {
			initialProps: { loading: true },
		});
		advance(99);
		expect(result.current).toEqual({ pending: true, showSkeleton: false });
		rerender({ loading: false });
		expect(result.current).toEqual({ pending: false, showSkeleton: false });
		advance(500);
		expect(result.current.showSkeleton).toBe(false);
	});

	test("slow requests show the skeleton after 100 ms and keep it visible for 150 ms", () => {
		const { result, rerender } = renderHook(({ loading }) => useNotificationLoading(loading), {
			initialProps: { loading: true },
		});
		advance(100);
		expect(result.current.showSkeleton).toBe(true);
		advance(20);
		rerender({ loading: false });
		advance(129);
		expect(result.current).toEqual({ pending: true, showSkeleton: true });
		advance(1);
		expect(result.current).toEqual({ pending: false, showSkeleton: false });
	});

	test("a long request reveals the form immediately when it finishes", () => {
		const { result, rerender } = renderHook(({ loading }) => useNotificationLoading(loading), {
			initialProps: { loading: true },
		});
		advance(500);
		rerender({ loading: false });
		expect(result.current).toEqual({ pending: false, showSkeleton: false });
	});

	test("a new request cancels a pending skeleton dismissal", () => {
		const { result, rerender } = renderHook(({ loading }) => useNotificationLoading(loading), {
			initialProps: { loading: true },
		});
		advance(100);
		rerender({ loading: false });
		advance(20);
		rerender({ loading: true });
		advance(200);
		expect(result.current).toEqual({ pending: true, showSkeleton: true });
		rerender({ loading: false });
		expect(result.current.pending).toBe(false);
	});

	test("closing before the delay cancels its timer", () => {
		const { unmount } = renderHook(() => useNotificationLoading(true));
		unmount();
		expect(jest.getTimerCount()).toBe(0);
	});
});
