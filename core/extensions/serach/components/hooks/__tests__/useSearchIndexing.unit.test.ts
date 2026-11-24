import { type UseSearchIndexingArgs, useSearchIndexing } from "@ext/serach/components/hooks/useSearchIndexing";
import { act, renderHook, waitFor } from "@testing-library/react";
import { createFakeGateway, createNdjsonStream } from "../../model/__tests__/fixtures";

const render = (overrides: Partial<UseSearchIndexingArgs> = {}) => {
	const gateway = createFakeGateway();
	const stream = createNdjsonStream();
	gateway.indexingProgress.mockResolvedValue(stream.reader);

	const onIndexUpdated = jest.fn();
	const initialProps: UseSearchIndexingArgs = {
		gateway,
		enabled: true,
		reindexOnOpen: false,
		resourceFilter: "with",
		onIndexUpdated,
		...overrides,
	};

	const result = renderHook((args: UseSearchIndexingArgs) => useSearchIndexing(args), { initialProps });
	return { ...result, gateway, stream, onIndexUpdated, initialProps };
};

describe("useSearchIndexing", () => {
	it("reports nothing in progress before any update", () => {
		const { result } = render();

		expect(result.current).toEqual({ inProgress: false, progress: 1 });
	});

	describe("reindex on open", () => {
		it("resets the index before streaming where the index is local", async () => {
			const { gateway } = render({ reindexOnOpen: true, catalogName: "docs" });

			await waitFor(() => expect(gateway.resetIndex).toHaveBeenCalledWith("docs"));
			await waitFor(() => expect(gateway.indexingProgress).toHaveBeenCalledTimes(1));
		});

		it("searches again once the reindex on open changed the index", async () => {
			const { rerender, gateway, onIndexUpdated, initialProps } = render({ enabled: false, reindexOnOpen: true });
			gateway.resetIndex.mockResolvedValue({ changed: true, version: 3 });

			rerender({ ...initialProps, enabled: true });

			await waitFor(() => expect(onIndexUpdated).toHaveBeenCalledTimes(1));
		});

		it("does not search again when the reindex on open changed nothing", async () => {
			const { gateway, onIndexUpdated } = render({ reindexOnOpen: true, catalogName: "docs" });

			await waitFor(() => expect(gateway.resetIndex).toHaveBeenCalledWith("docs"));
			await act(async () => {});

			expect(onIndexUpdated).not.toHaveBeenCalled();
		});

		it("searches once when both the reindex on open and the stream report the same change", async () => {
			const { rerender, gateway, stream, onIndexUpdated, initialProps } = render({
				enabled: false,
				reindexOnOpen: true,
			});
			gateway.resetIndex.mockResolvedValue({ changed: true, version: 3 });

			rerender({ ...initialProps, enabled: true });
			await waitFor(() => expect(onIndexUpdated).toHaveBeenCalledTimes(1));
			await act(() => stream.push({ type: "updated", version: 3 }));

			expect(onIndexUpdated).toHaveBeenCalledTimes(1);
		});

		it("does not search again when the dialog closed before the reindex on open was over", async () => {
			const { rerender, gateway, onIndexUpdated, initialProps } = render({ enabled: false, reindexOnOpen: true });
			let finishReindex: () => void;
			gateway.resetIndex.mockImplementation(
				() =>
					new Promise((resolve) => {
						finishReindex = () => resolve({ changed: true, version: 3 });
					}),
			);

			rerender({ ...initialProps, enabled: true });
			await waitFor(() => expect(gateway.resetIndex).toHaveBeenCalled());
			rerender({ ...initialProps, enabled: false });
			await act(async () => finishReindex());

			expect(onIndexUpdated).not.toHaveBeenCalled();
		});

		it("only streams where the index is remote", async () => {
			const { gateway } = render();

			await waitFor(() => expect(gateway.indexingProgress).toHaveBeenCalledTimes(1));
			expect(gateway.resetIndex).not.toHaveBeenCalled();
		});
	});

	describe("progress stream", () => {
		it("tracks partial progress", async () => {
			const { result, stream, gateway } = render();
			await waitFor(() => expect(gateway.indexingProgress).toHaveBeenCalled());

			await act(() => stream.push({ type: "progress", progress: 0.4 }));

			expect(result.current).toEqual({ inProgress: true, progress: 0.4 });
		});

		it("completes once done arrives", async () => {
			const { result, stream, gateway } = render();
			await waitFor(() => expect(gateway.indexingProgress).toHaveBeenCalled());
			await act(() => stream.push({ type: "progress", progress: 0.4 }));

			await act(() => stream.push({ type: "done" }));

			expect(result.current).toEqual({ inProgress: false, progress: 1 });
		});

		it("searches again once per index version the stream announces", async () => {
			const { result, stream, gateway, onIndexUpdated } = render();
			await waitFor(() => expect(gateway.indexingProgress).toHaveBeenCalled());

			await act(() => stream.push({ type: "updated", version: 1 }));
			await act(() => stream.push({ type: "done" }));
			await act(() => stream.push({ type: "updated", version: 1 }));
			await act(() => stream.push({ type: "updated", version: 2 }));

			expect(onIndexUpdated).toHaveBeenCalledTimes(2);
			expect(result.current).toEqual({ inProgress: false, progress: 1 });
		});

		it("does not search again on progress or done alone", async () => {
			const { stream, gateway, onIndexUpdated } = render();
			await waitFor(() => expect(gateway.indexingProgress).toHaveBeenCalled());

			await act(() => stream.push({ type: "progress", progress: 0.4 }));
			for (let beat = 0; beat < 5; beat++) await act(() => stream.push({ type: "done" }));

			expect(onIndexUpdated).not.toHaveBeenCalled();
		});
	});

	describe("lifecycle", () => {
		it("does not touch the index while closed", () => {
			const { gateway } = render({ enabled: false });

			expect(gateway.indexingProgress).not.toHaveBeenCalled();
		});

		it("aborts the stream when the dialog closes", async () => {
			const { rerender, gateway, initialProps } = render();
			await waitFor(() => expect(gateway.indexingProgress).toHaveBeenCalled());

			rerender({ ...initialProps, enabled: false });

			expect(gateway.lastSignal().aborted).toBe(true);
		});

		it("aborts the stream on unmount", async () => {
			const { unmount, gateway } = render();
			await waitFor(() => expect(gateway.indexingProgress).toHaveBeenCalled());

			unmount();

			expect(gateway.lastSignal().aborted).toBe(true);
		});

		it("restarts the stream when the resource filter changes", async () => {
			const { rerender, gateway, initialProps } = render();
			await waitFor(() => expect(gateway.indexingProgress).toHaveBeenCalledTimes(1));

			rerender({ ...initialProps, resourceFilter: "only" });

			await waitFor(() => expect(gateway.indexingProgress).toHaveBeenCalledTimes(2));
			expect(gateway.indexingProgress).toHaveBeenLastCalledWith("only", expect.any(AbortSignal));
		});
	});
});
