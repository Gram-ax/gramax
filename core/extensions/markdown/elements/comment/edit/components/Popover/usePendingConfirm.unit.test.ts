import { act, renderHook } from "@testing-library/react";
import { usePendingConfirm } from "./usePendingConfirm";

const deferred = () => {
	let resolve: (value: boolean) => void;
	const promise = new Promise<boolean>((done) => {
		resolve = done;
	});
	return { promise, resolve };
};

describe("usePendingConfirm", () => {
	test("is sending until the promise of the confirm settles, and lets no second send through meanwhile", async () => {
		const request = deferred();
		const onConfirm = jest.fn(() => request.promise);
		const { result } = renderHook(() => usePendingConfirm(onConfirm));

		act(() => result.current.confirm([]));
		act(() => result.current.confirm([]));
		expect(result.current.sending).toBe(true);
		expect(onConfirm).toHaveBeenCalledTimes(1);

		await act(async () => request.resolve(false));
		expect(result.current.sending).toBe(false);
		act(() => result.current.confirm([]));
		expect(onConfirm).toHaveBeenCalledTimes(2);
	});

	test("never shows sending for a confirm that returns at once", () => {
		const { result } = renderHook(() => usePendingConfirm(() => undefined));

		act(() => result.current.confirm([]));
		expect(result.current.sending).toBe(false);
	});
});
