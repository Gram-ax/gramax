import useModalHistoryEntry from "@core-ui/hooks/useModalHistoryEntry";
import { act, renderHook, waitFor } from "@testing-library/react";

const claimed = () => !!(window.history.state as { modalHistoryEntry?: boolean })?.modalHistoryEntry;

const pressBack = async () => {
	act(() => window.history.back());
	await waitFor(() => expect(claimed()).toBe(false));
};

describe("An open modal owns one entry in browser history", () => {
	beforeEach(() => window.history.replaceState(null, "", window.location.href));

	test("claiming marks the entry, so the article can tell it apart from its own", () => {
		const { result } = renderHook(() => useModalHistoryEntry(() => undefined));

		act(() => result.current.claim());

		expect(claimed()).toBe(true);
	});

	test("claiming twice does not stack two entries — one Back would not be enough", async () => {
		const { result } = renderHook(() => useModalHistoryEntry(() => undefined));

		act(() => result.current.claim());
		act(() => result.current.claim());
		await pressBack();

		expect(claimed()).toBe(false);
	});

	test("Back closes the modal instead of leaving the article", async () => {
		const onBack = jest.fn();
		const { result } = renderHook(() => useModalHistoryEntry(onBack));

		act(() => result.current.claim());
		await pressBack();

		expect(onBack).toHaveBeenCalledTimes(1);
	});

	test("the entry Back already ate is not given back a second time", async () => {
		const { result, unmount } = renderHook(() => useModalHistoryEntry(() => undefined));
		act(() => result.current.claim());
		await pressBack();
		const back = jest.spyOn(window.history, "back");

		unmount();

		expect(back).not.toHaveBeenCalled();
		back.mockRestore();
	});

	test("closing by the button takes the entry back, so Back in the article works at once", async () => {
		const { result, unmount } = renderHook(() => useModalHistoryEntry(() => undefined));
		act(() => result.current.claim());
		expect(claimed()).toBe(true);

		unmount();

		await waitFor(() => expect(claimed()).toBe(false));
	});

	test("staying in the modal claims the entry again", async () => {
		const { result } = renderHook(() => useModalHistoryEntry(() => undefined));
		act(() => result.current.claim());
		await pressBack();

		act(() => result.current.claim());

		expect(claimed()).toBe(true);
	});
});
