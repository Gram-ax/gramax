import { act, renderHook } from "@testing-library/react";
import { useCopyFeedback } from "./useCopyFeedback";

const mockCopy = jest.fn();
jest.mock("@core-ui/utils/clipboard", () => ({ tryCopyToClipboard: (...args: unknown[]) => mockCopy(...args) }));

it("copies the supplied catalog URL and clears the confirmation", async () => {
	jest.useFakeTimers();
	mockCopy.mockResolvedValue(true);
	const { result, unmount } = renderHook(() => useCopyFeedback("https://editor.example/catalog"));
	await act(async () => {
		await result.current.onCopy();
	});
	expect(mockCopy).toHaveBeenCalledWith("https://editor.example/catalog", { showPopover: false });
	expect(result.current.isCopied).toBe(true);
	act(() => jest.advanceTimersByTime(1500));
	expect(result.current.isCopied).toBe(false);
	unmount();
	jest.useRealTimers();
});

it("resets the confirmation immediately when the URL changes", async () => {
	jest.useFakeTimers();
	mockCopy.mockResolvedValue(true);
	const { result, rerender, unmount } = renderHook(({ url }) => useCopyFeedback(url), {
		initialProps: { url: "https://editor.example/catalog" },
	});
	await act(async () => {
		await result.current.onCopy();
	});
	expect(result.current.isCopied).toBe(true);

	rerender({ url: "https://editor.example/catalog/article" });
	expect(result.current.isCopied).toBe(false);

	rerender({ url: "https://editor.example/catalog" });
	expect(result.current.isCopied).toBe(false);

	unmount();
	jest.useRealTimers();
});
