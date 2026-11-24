import { act, renderHook } from "@testing-library/react";
import type { ClipboardEvent, DragEvent } from "react";
import { useChatPanelFiles } from "./useChatPanelFiles";

const mockAttachFiles = jest.fn();
let mockDisabled = false;
let mockAgentMode = "full";

jest.mock("./useAttachFiles", () => ({
	useAttachFiles: () => ({
		attachFiles: mockAttachFiles,
		isAttaching: () => false,
		fileError: null,
		setFileError: jest.fn(),
	}),
}));
jest.mock("./useChatComposerDisabled", () => ({ useChatComposerDisabled: () => mockDisabled }));
jest.mock("@ext/agent/core/agentMode", () => ({ getAgentMode: () => mockAgentMode }));

const pasteEvent = (files: File[], text: Record<string, string> = {}) =>
	({
		preventDefault: jest.fn(),
		clipboardData: { files, getData: (type: string) => text[type] ?? "" },
	}) as unknown as ClipboardEvent;

const dropEvent = (files: File[]) =>
	({
		preventDefault: jest.fn(),
		dataTransfer: { types: ["Files"], files },
	}) as unknown as DragEvent;

describe("useChatPanelFiles paste", () => {
	beforeEach(() => {
		mockAttachFiles.mockClear();
		mockDisabled = false;
		mockAgentMode = "full";
	});

	it("attaches pasted files of any type", () => {
		const files = [new File(["a"], "voice.mp3", { type: "audio/mpeg" }), new File(["b"], "notes.md")];
		const { result } = renderHook(() => useChatPanelFiles());

		const event = pasteEvent(files);
		act(() => result.current.panelProps.onPaste(event));

		expect(event.preventDefault).toHaveBeenCalled();
		expect(mockAttachFiles).toHaveBeenCalledWith(files);
	});

	it("leaves an office selection to be pasted as text", () => {
		const { result } = renderHook(() => useChatPanelFiles());

		const event = pasteEvent([new File(["x"], "image.png")], {
			"text/plain": "cell",
			"text/html": "<td>cell</td>",
		});
		act(() => result.current.panelProps.onPaste(event));

		expect(event.preventDefault).not.toHaveBeenCalled();
		expect(mockAttachFiles).not.toHaveBeenCalled();
	});

	it("ignores pasted files while the composer is disabled", () => {
		mockDisabled = true;
		const { result } = renderHook(() => useChatPanelFiles());

		act(() => result.current.panelProps.onPaste(pasteEvent([new File(["x"], "a.png")])));

		expect(mockAttachFiles).not.toHaveBeenCalled();
	});

	it("ignores pasted files on the portal", () => {
		mockAgentMode = "readOnly";
		const { result } = renderHook(() => useChatPanelFiles());

		act(() => result.current.panelProps.onPaste(pasteEvent([new File(["x"], "a.png")])));

		expect(mockAttachFiles).not.toHaveBeenCalled();
	});
});

describe("useChatPanelFiles drop", () => {
	beforeEach(() => {
		mockAttachFiles.mockClear();
		mockDisabled = false;
		mockAgentMode = "full";
	});

	it("attaches dropped files", () => {
		const files = [new File(["x"], "a.png")];
		const { result } = renderHook(() => useChatPanelFiles());

		act(() => result.current.panelProps.onDrop(dropEvent(files)));

		expect(mockAttachFiles).toHaveBeenCalledWith(files);
	});

	it("ignores dropped files on the portal", () => {
		mockAgentMode = "readOnly";
		const { result } = renderHook(() => useChatPanelFiles());

		const dragOver = dropEvent([new File(["x"], "a.png")]);
		act(() => result.current.panelProps.onDragOver(dragOver));
		act(() => result.current.panelProps.onDrop(dropEvent([new File(["x"], "a.png")])));

		expect(dragOver.preventDefault).not.toHaveBeenCalled();
		expect(result.current.isDragging).toBe(false);
		expect(mockAttachFiles).not.toHaveBeenCalled();
	});
});
