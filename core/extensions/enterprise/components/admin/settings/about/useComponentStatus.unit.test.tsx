import { GesError } from "@ext/enterprise/errors/GesError";
import { act, renderHook, waitFor } from "@testing-library/react";
import { useComponentStatus } from "./useComponentStatus";

const mockGetStatus = jest.fn();
jest.mock("@ext/enterprise/components/admin/contexts/SettingsContext", () => ({
	useSettings: () => ({ getSystemStatus: mockGetStatus }),
}));
jest.mock("@ext/errorHandlers/client/ErrorConfirmService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest uses this exact ES module interop marker.
	__esModule: true,
	default: { notify: jest.fn() },
}));
const snapshot = {
	staleAfterMs: 15 * 60_000,
	status: "degraded",
	components: [{ id: "ai", status: "unhealthy", checkedAt: new Date().toISOString() }],
	warnings: [],
};

beforeEach(() => mockGetStatus.mockReset());
afterEach(() => jest.restoreAllMocks());

test("keeps the last snapshot and its check times when refreshing fails", async () => {
	mockGetStatus.mockResolvedValueOnce(snapshot).mockRejectedValueOnce(new GesError("offline"));
	const { result } = renderHook(() => useComponentStatus());
	await waitFor(() => expect(result.current.snapshot).toEqual(snapshot));
	await act(() => result.current.reload());
	expect(result.current.failed).toBe(true);
	expect(result.current.snapshot).toEqual(snapshot);
	expect(result.current.loading).toBe(false);
});

test("prevents duplicate refreshes and ignores a result after unmount", async () => {
	let finish: (value: unknown) => void;
	mockGetStatus.mockReturnValue(
		new Promise((resolve) => {
			finish = resolve;
		}),
	);
	const { result, unmount } = renderHook(() => useComponentStatus());
	await act(() => result.current.reload());
	expect(mockGetStatus).toHaveBeenCalledTimes(1);
	const signal = mockGetStatus.mock.calls[0][0] as AbortSignal;
	unmount();
	expect(signal.aborted).toBe(true);
	await act(async () => finish(snapshot));
});

test("times out a hung status request and resumes background polling after recovery", async () => {
	jest.useFakeTimers();
	jest.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
	const recovered = {
		...snapshot,
		components: [{ ...snapshot.components[0], status: "healthy" }],
	};
	let signal: AbortSignal;
	mockGetStatus
		.mockResolvedValueOnce(snapshot)
		.mockImplementationOnce(
			(requestSignal: AbortSignal) =>
				new Promise((_, reject) => {
					signal = requestSignal;
					signal.addEventListener("abort", () => reject(signal.reason), { once: true });
				}),
		)
		.mockResolvedValue(recovered);
	const { result, unmount } = renderHook(() => useComponentStatus());
	try {
		await act(async () => {
			await Promise.resolve();
		});
		let refreshing: Promise<void>;
		act(() => {
			refreshing = result.current.reload();
		});
		await act(async () => {
			await jest.advanceTimersByTimeAsync(10_000);
			await refreshing;
		});
		expect(signal.aborted).toBe(true);
		expect(signal.reason.name).toBe("TimeoutError");
		expect(result.current.failed).toBe(true);
		expect(result.current.loading).toBe(false);
		expect(result.current.snapshot).toEqual(snapshot);
		await act(async () => jest.advanceTimersByTimeAsync(50_000));
		expect(mockGetStatus).toHaveBeenCalledTimes(3);
		expect(result.current.failed).toBe(false);
		expect(result.current.snapshot).toEqual(recovered);
	} finally {
		unmount();
		jest.useRealTimers();
	}
});

test("refreshes a visible page and preserves the server check time after recovery", async () => {
	jest.useFakeTimers();
	jest.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
	const recovered = {
		...snapshot,
		status: "healthy",
		components: [{ ...snapshot.components[0], status: "healthy" }],
	};
	mockGetStatus.mockResolvedValueOnce(snapshot).mockResolvedValue(recovered);
	const { result, unmount } = renderHook(() => useComponentStatus());
	try {
		await act(async () => {
			await Promise.resolve();
		});
		expect(mockGetStatus).toHaveBeenCalledTimes(1);
		await act(async () => jest.advanceTimersByTime(60_000));
		expect(mockGetStatus).toHaveBeenCalledTimes(2);
		expect(result.current.snapshot).toEqual(recovered);
		expect(result.current.snapshot.components[0].checkedAt).toBe(snapshot.components[0].checkedAt);
		unmount();
		await act(async () => jest.advanceTimersByTime(2 * 60_000));
		expect(mockGetStatus).toHaveBeenCalledTimes(2);
	} finally {
		unmount();
		jest.useRealTimers();
	}
});

test("expires hidden results without requests and refreshes when the page becomes visible", async () => {
	jest.useFakeTimers();
	let visibility: DocumentVisibilityState = "hidden";
	jest.spyOn(document, "visibilityState", "get").mockImplementation(() => visibility);
	mockGetStatus.mockResolvedValue(snapshot);
	const { result, unmount } = renderHook(() => useComponentStatus());
	try {
		await act(async () => {
			await Promise.resolve();
		});
		await act(async () => jest.advanceTimersByTime(16 * 60_000));
		expect(result.current.snapshot.components[0].status).toBe("stale");
		expect(mockGetStatus).toHaveBeenCalledTimes(1);
		const recovered = {
			...snapshot,
			components: [{ ...snapshot.components[0], status: "healthy", checkedAt: new Date().toISOString() }],
		};
		mockGetStatus.mockResolvedValue(recovered);
		visibility = "visible";
		await act(async () => document.dispatchEvent(new Event("visibilitychange")));
		expect(mockGetStatus).toHaveBeenCalledTimes(2);
		expect(result.current.snapshot).toEqual(recovered);
	} finally {
		unmount();
		jest.useRealTimers();
	}
});
