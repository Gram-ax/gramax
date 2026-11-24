import { act, renderHook } from "@testing-library/react";
import type { DragEvent } from "react";
import { useFileDrop } from "./useFileDrop";

const dragEvent = (types: string[], files: File[] = []) =>
	({
		preventDefault: jest.fn(),
		dataTransfer: { types, files },
		currentTarget: { contains: () => false },
		relatedTarget: null,
	}) as unknown as DragEvent;

describe("useFileDrop", () => {
	it("highlights while files are dragged over and hands them over on drop", () => {
		const onFiles = jest.fn();
		const file = new File(["x"], "photo.png", { type: "image/png" });
		const { result } = renderHook(() => useFileDrop(onFiles));

		const over = dragEvent(["Files"]);
		act(() => result.current.dropProps.onDragOver(over));
		expect(over.preventDefault).toHaveBeenCalled();
		expect(result.current.isDragging).toBe(true);

		act(() => result.current.dropProps.onDrop(dragEvent(["Files"], [file])));
		expect(result.current.isDragging).toBe(false);
		expect(onFiles).toHaveBeenCalledWith([file]);
	});

	it("ignores drags without files", () => {
		const { result } = renderHook(() => useFileDrop(jest.fn()));

		const over = dragEvent(["text/plain"]);
		act(() => result.current.dropProps.onDragOver(over));

		expect(over.preventDefault).not.toHaveBeenCalled();
		expect(result.current.isDragging).toBe(false);
	});

	it("ignores drops while disabled", () => {
		const onFiles = jest.fn();
		const { result } = renderHook(() => useFileDrop(onFiles, true));

		act(() => result.current.dropProps.onDragOver(dragEvent(["Files"])));
		act(() => result.current.dropProps.onDrop(dragEvent(["Files"], [new File(["x"], "a.png")])));

		expect(result.current.isDragging).toBe(false);
		expect(onFiles).not.toHaveBeenCalled();
	});

	it("clears the highlight when the pointer leaves the drop zone", () => {
		const { result } = renderHook(() => useFileDrop(jest.fn()));

		act(() => result.current.dropProps.onDragOver(dragEvent(["Files"])));
		act(() => result.current.dropProps.onDragLeave(dragEvent(["Files"])));

		expect(result.current.isDragging).toBe(false);
	});
});
