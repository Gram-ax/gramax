import type { RemoteProgress } from "@ext/git/core/GitCommands/model/GitCommandsModel";
import { act, renderHook } from "@testing-library/react";

const mockPushPath = jest.fn();
const mockState: { progress: RemoteProgress | null } = { progress: null };

jest.mock("@core/Api/useRouter", () => ({
	// biome-ignore lint/style/useNamingConvention: jest module-factory flag
	__esModule: true,
	useRouter: () => ({ pushPath: mockPushPath }),
}));

jest.mock("@core-ui/hooks/useApi", () => ({
	// biome-ignore lint/style/useNamingConvention: jest module-factory flag
	__esModule: true,
	useApi: () => ({ data: mockState.progress, error: null, status: 0, call: jest.fn(), reset: jest.fn() }),
}));

import { snapshot } from "@core-ui/AppBusy";
import useRemoteProgress from "@ext/git/actions/Clone/logic/useRemoteProgress";

// Via snapshot rather than window.appBusy: that bridge (AppBusyDebug) is an e2e contract and is
// not imported here.
const cloneHolds = () => snapshot().counts.clone ?? 0;

const finish = { type: "finish", data: { isCancelled: false } } as unknown as RemoteProgress;
const failed = { type: "error", data: { error: new Error("boom") } } as unknown as RemoteProgress;

const render = (redirectOnClone: string | null) =>
	renderHook(() => useRemoteProgress("test-catalog", redirectOnClone, false, jest.fn()));

describe("useRemoteProgress holds the busy signal for the whole clone", () => {
	beforeEach(() => {
		mockState.progress = null;
		mockPushPath.mockClear();
		(globalThis as unknown as { refreshPage: unknown }).refreshPage = jest.fn();
	});

	afterEach(() => {
		expect(cloneHolds()).toBe(0);
	});

	test("no hold before the clone starts", () => {
		const { unmount } = render(null);
		expect(cloneHolds()).toBe(0);
		unmount();
	});

	test("hold is taken for the duration of the clone", () => {
		const { result, unmount } = render(null);

		act(() => result.current.start());

		expect(result.current.isCloning).toBe(true);
		expect(cloneHolds()).toBe(1);

		unmount();
	});

	test("hold is released when the clone finishes with a redirect", () => {
		const { result, rerender } = render("/test-catalog");

		act(() => result.current.start());
		expect(cloneHolds()).toBe(1);

		mockState.progress = finish;
		act(() => rerender());

		expect(result.current.isCloning).toBe(false);
		expect(mockPushPath).toHaveBeenCalledWith("/test-catalog");
		expect(cloneHolds()).toBe(0);
	});

	test("hold is released when the clone finishes without a redirect", () => {
		const { result, rerender } = render(null);

		act(() => result.current.start());
		expect(cloneHolds()).toBe(1);

		mockState.progress = finish;
		act(() => rerender());

		expect(result.current.isCloning).toBe(false);
		expect(cloneHolds()).toBe(0);
	});

	test("hold is released when the clone fails", () => {
		const { result, rerender } = render(null);

		act(() => result.current.start());
		expect(cloneHolds()).toBe(1);

		mockState.progress = failed;
		act(() => rerender());

		expect(result.current.error).toBeTruthy();
		expect(cloneHolds()).toBe(0);
	});

	test("hold is released when the card unmounts mid-clone", () => {
		const { result, unmount } = render(null);

		act(() => result.current.start());
		expect(cloneHolds()).toBe(1);

		unmount();

		expect(cloneHolds()).toBe(0);
	});

	test("two cards cloning at once hold and release independently", () => {
		const first = render(null);
		const second = render(null);

		act(() => first.result.current.start());
		act(() => second.result.current.start());
		expect(cloneHolds()).toBe(2);

		first.unmount();
		expect(cloneHolds()).toBe(1);

		second.unmount();
		expect(cloneHolds()).toBe(0);
	});
});
