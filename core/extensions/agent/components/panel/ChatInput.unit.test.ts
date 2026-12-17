import { act, fireEvent, render, screen } from "@testing-library/react";
import { TooltipProvider } from "@ui-kit/Tooltip";
import { createElement } from "react";
import type { StoredAttachment } from "../../core/attachmentStore";
import type { Dictation } from "../hooks/useDictation";
import useChatStore, { setChatState } from "../store/ChatStore";
import { ChatInput } from "./ChatInput";

let mockEnvironment: string;

jest.mock("../hooks/useStoredAttachmentSrc", () => ({
	useStoredAttachmentSrc: () => ({ src: null, blob: null, failed: false }),
}));

jest.mock("@core-ui/ContextServices/PlatformService", () => ({
	// biome-ignore lint/style/useNamingConvention: ESM interop flag
	__esModule: true,
	default: {
		get value() {
			return mockEnvironment;
		},
		get isTauri() {
			return mockEnvironment === "tauri";
		},
		get isDocportal() {
			return mockEnvironment === "docportal";
		},
	},
}));

const idleDictation: Dictation = {
	available: false,
	transcriptionAvailable: false,
	state: "idle",
	levels: null,
	recordedBytes: 0,
	maxRecordingBytes: 100 * 1024 * 1024,
	limitReached: false,
	unsavedRecording: false,
	error: null,
	transcribingPaths: [],
	start: jest.fn(),
	stop: jest.fn(),
	retrySave: jest.fn(),
	discardUnsaved: jest.fn(),
	dismissLimitReached: jest.fn(),
	transcribe: jest.fn(),
	cancel: jest.fn(),
	clearError: jest.fn(),
};

const createAttach = () => ({
	attachFiles: jest.fn(),
	detachFile: jest.fn(),
	dropAttachment: jest.fn(),
	restoreAttachment: jest.fn(),
	deleteAttachmentFile: jest.fn(),
	isAttaching: () => false,
	fileError: null,
	setFileError: jest.fn(),
});

const renderChatInput = (
	dictation: Partial<Dictation> = {},
	attachments: StoredAttachment[] = [],
	attach = createAttach(),
	onSubmit = jest.fn(),
	sending = false,
) =>
	render(
		createElement(
			TooltipProvider,
			null,
			createElement(ChatInput, {
				attach: attach as never,
				attachments,
				onSubmit,
				sending,
				selectedSkill: null,
				browserAllowed: false,
				onSkillChange: jest.fn(),
				onBrowserAllowedChange: jest.fn(),
				models: [],
				modelPickAvailable: false,
				onModelChange: jest.fn(),
				dictation: { ...idleDictation, transcriptionAvailable: !!dictation.available, ...dictation },
			}),
		),
	);

describe("ChatInput browser toggle", () => {
	it.each(["docportal"])("is hidden in %s", (environment) => {
		mockEnvironment = environment;
		renderChatInput();
		expect(screen.queryByRole("button", { name: "Web search" })).toBeNull();
	});

	it.each(["web", "tauri"])("is shown in %s", (environment) => {
		mockEnvironment = environment;
		renderChatInput();
		expect(screen.getByRole("button", { name: "Web search" })).not.toBeNull();
	});
});

describe("ChatInput queue shortcuts", () => {
	beforeEach(() => {
		mockEnvironment = "web";
		setChatState({ draft: "follow-up" });
	});

	afterEach(() => setChatState({ draft: "" }));

	it("queues with Enter and steers with Ctrl+Enter", () => {
		const onSubmit = jest.fn();
		renderChatInput({}, [], createAttach(), onSubmit, true);
		const input = screen.getByRole("textbox");

		fireEvent.keyDown(input, { key: "Enter" });
		fireEvent.keyDown(input, { key: "Enter", ctrlKey: true });
		fireEvent.keyDown(input, { key: "Enter", metaKey: true });

		expect(onSubmit.mock.calls).toEqual([[false], [true], [true]]);
	});

	it("keeps Shift+Enter and IME confirmation available for typing", () => {
		const onSubmit = jest.fn();
		renderChatInput({}, [], createAttach(), onSubmit, true);
		const input = screen.getByRole("textbox");

		fireEvent.keyDown(input, { key: "Enter", shiftKey: true });
		fireEvent.keyDown(input, { key: "Enter", isComposing: true });

		expect(onSubmit).not.toHaveBeenCalled();
	});
});

describe("ChatInput dictation", () => {
	beforeEach(() => {
		mockEnvironment = "web";
	});

	it("hides the microphone when transcription is unavailable", () => {
		renderChatInput();
		expect(screen.queryByRole("button", { name: "Dictate" })).toBeNull();
	});

	it("shows the microphone when transcription is available", () => {
		renderChatInput({ available: true });
		expect(screen.getByRole("button", { name: "Dictate" })).not.toBeNull();
	});

	it("turns the microphone into cancel and stop while recording", () => {
		renderChatInput({ available: true, state: "recording" });
		expect(screen.queryByRole("button", { name: "Dictate" })).toBeNull();
		expect(screen.getByRole("button", { name: "Cancel recording" })).not.toBeNull();
		expect(screen.getByRole("button", { name: "Stop recording" })).not.toBeNull();
		expect(screen.getByRole("timer", { name: "Recording duration" }).textContent).toBe("0:00");
	});

	describe("recording timer", () => {
		beforeEach(() => jest.useFakeTimers());
		afterEach(() => jest.useRealTimers());

		it("counts the recording time", () => {
			renderChatInput({ available: true, state: "recording", recordedBytes: 4000 });
			act(() => jest.advanceTimersByTime(65_000));
			expect(screen.getByRole("timer", { name: "Recording duration" }).textContent).toBe("1:05");
		});

		it("warns when the file is about to reach the size limit", () => {
			renderChatInput({ available: true, state: "recording", recordedBytes: 40_000, maxRecordingBytes: 60_000 });
			act(() => jest.advanceTimersByTime(10_000));
			expect(screen.getByRole("timer", { name: "Recording duration" }).textContent).toBe("Stops in 5 s");
		});
	});

	it("tells that the recording was stopped at the size limit", () => {
		renderChatInput({ available: true, limitReached: true });
		expect(screen.getByText(/Recording stopped: the file reached its size limit/)).not.toBeNull();
	});

	it("keeps an unsaved recording until it is saved or deleted", () => {
		const retrySave = jest.fn();
		renderChatInput({ available: true, unsavedRecording: true, retrySave });

		fireEvent.click(screen.getByRole("button", { name: "Retry" }));

		expect(retrySave).toHaveBeenCalled();
		expect(screen.getByRole("button", { name: "Delete recording" })).not.toBeNull();
		expect((screen.getByRole("button", { name: "Dictate" }) as HTMLButtonElement).disabled).toBe(true);
	});

	const voiceInfo = (transcript: string | null) => ({
		transcript,
		transcriptInMessage: transcript !== null,
		peaks: [0.5, 1],
		duration: 12,
	});

	const voiceMessage = (voice: StoredAttachment["voice"]): StoredAttachment => ({
		originalFilename: "voice-message.webm",
		storagePath: "sessions/s1/files/v1/voice-message.webm",
		size: 1,
		mime: "audio/webm",
		voice,
	});

	it("offers to transcribe a voice message in its tile and keeps the microphone", () => {
		renderChatInput({ available: true }, [voiceMessage(voiceInfo(null))]);
		expect(screen.getByRole("button", { name: "Dictate" })).not.toBeNull();
		expect(screen.getByRole("button", { name: "Transcribe to text" })).not.toBeNull();
	});

	describe("keeping only the text", () => {
		beforeEach(() => useChatStore.setState({ activeSessionId: "s1", draft: "привет" }));
		afterEach(() => useChatStore.setState({ activeSessionId: null, draft: "", attachments: [] }));

		it("removes the audio with a chance to undo", () => {
			const voice = voiceMessage(voiceInfo("привет"));
			const attach = createAttach();
			useChatStore.setState({ attachments: [voice] });
			renderChatInput({ available: true }, [voice], attach);

			fireEvent.click(screen.getByRole("button", { name: "Keep only the text" }));
			expect(attach.dropAttachment).toHaveBeenCalledWith(voice);
			expect(screen.getByText("Voice message deleted")).not.toBeNull();

			fireEvent.click(screen.getByRole("button", { name: "Undo" }));
			expect(attach.restoreAttachment).toHaveBeenCalledWith(voice, 0);
			expect(attach.deleteAttachmentFile).not.toHaveBeenCalled();
		});

		it("deletes the removed audio when the message is sent", () => {
			const voice = voiceMessage(voiceInfo("привет"));
			const attach = createAttach();
			const onSubmit = jest.fn();
			renderChatInput({ available: true }, [voice], attach, onSubmit);

			fireEvent.click(screen.getByRole("button", { name: "Keep only the text" }));
			fireEvent.click(screen.getByRole("button", { name: "Send" }));

			expect(attach.deleteAttachmentFile).toHaveBeenCalledWith("s1", voice);
			expect(onSubmit).toHaveBeenCalled();
			expect(screen.queryByText("Voice message deleted")).toBeNull();
		});

		it("allows undo when removing a voice message with the close button", () => {
			const voice = voiceMessage(voiceInfo(null));
			const attach = createAttach();
			useChatStore.setState({ attachments: [voice] });
			renderChatInput({}, [voice], attach);

			fireEvent.click(screen.getByRole("button", { name: "Remove attachment" }));
			expect(attach.dropAttachment).toHaveBeenCalledWith(voice);
			expect(attach.detachFile).not.toHaveBeenCalled();
			expect(attach.deleteAttachmentFile).not.toHaveBeenCalled();

			fireEvent.click(screen.getByRole("button", { name: "Undo" }));
			expect(attach.restoreAttachment).toHaveBeenCalledWith(voice, 0);
		});
	});

	it("blocks sending by button and Enter while a voice message is being transcribed", () => {
		const voice = voiceMessage(voiceInfo(null));
		const onSubmit = jest.fn();
		renderChatInput({ available: true, transcribingPaths: [voice.storagePath] }, [voice], createAttach(), onSubmit);

		fireEvent.keyDown(screen.getByRole("textbox"), { key: "Enter" });

		expect((screen.getByRole("button", { name: "Send" }) as HTMLButtonElement).disabled).toBe(true);
		expect(onSubmit).not.toHaveBeenCalled();
	});

	it("shows an audio file as a file, not as a voice message", () => {
		renderChatInput({ available: true }, [voiceMessage(undefined)]);
		expect(screen.queryByRole("button", { name: "Transcribe to text" })).toBeNull();
	});
});

describe("ChatInput send", () => {
	beforeEach(() => {
		mockEnvironment = "web";
	});

	const notes: StoredAttachment = {
		originalFilename: "notes.md",
		storagePath: "sessions/s1/files/notes.md",
		size: 1,
		mime: "text/markdown",
	};

	it("is disabled without text and attachments", () => {
		renderChatInput();
		expect((screen.getByRole("button", { name: "Send" }) as HTMLButtonElement).disabled).toBe(true);
	});

	it("sends an attachment without text", () => {
		renderChatInput({}, [notes]);
		expect((screen.getByRole("button", { name: "Send" }) as HTMLButtonElement).disabled).toBe(false);
	});
});
