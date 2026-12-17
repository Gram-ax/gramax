import { act, renderHook } from "@testing-library/react";
import { useDownloadAsZip } from "./useDownloadAsZip";

jest.mock("@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider", () => ({
	useCatalogPropsStore: (selector: (state: { data: { name: string } }) => unknown) =>
		selector({ data: { name: "my-catalog" } }),
}));

describe("useDownloadAsZip", () => {
	const originalDebug = window.debug;

	afterEach(() => {
		window.debug = originalDebug;
	});

	it("tracks downloading state and passes an abort signal to window.debug.zip", async () => {
		let resolveZip: (value: boolean) => void = () => undefined;
		const zipMock = jest.fn(
			() =>
				new Promise<boolean>((resolve) => {
					resolveZip = resolve;
				}),
		);
		window.debug = { ...originalDebug, zip: zipMock } as unknown as typeof window.debug;

		const { result } = renderHook(() => useDownloadAsZip());

		let pendingDownload: Promise<void>;
		act(() => {
			pendingDownload = result.current.download();
		});
		expect(result.current.isDownloading).toBe(true);
		expect(zipMock).toHaveBeenCalledWith("my-catalog", { signal: expect.any(AbortSignal) });

		await act(async () => {
			resolveZip(true);
			await pendingDownload;
		});
		expect(result.current.isDownloading).toBe(false);
	});

	it("aborts an in-flight download on unmount", () => {
		let capturedSignal: AbortSignal | undefined;
		const zipMock = jest.fn(
			(_name: string, options?: { signal?: AbortSignal }) =>
				new Promise<boolean>(() => {
					capturedSignal = options?.signal;
				}),
		);
		window.debug = { ...originalDebug, zip: zipMock } as unknown as typeof window.debug;

		const { result, unmount } = renderHook(() => useDownloadAsZip());
		act(() => {
			void result.current.download();
		});
		expect(capturedSignal?.aborted).toBe(false);

		unmount();
		expect(capturedSignal?.aborted).toBe(true);
	});
});
