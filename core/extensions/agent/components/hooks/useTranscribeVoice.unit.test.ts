import useChatStore from "@ext/agent/components/store/ChatStore";
import type { VoiceAttachment } from "@ext/agent/components/utils/attachment";
import { act, renderHook } from "@testing-library/react";
import { useTranscribeVoice } from "./useTranscribeVoice";

const voice = {
	originalFilename: "voice-message.webm",
	storagePath: "sessions/s1/files/v1/voice-message.webm",
	size: 1,
	mime: "audio/webm",
	voice: { transcript: null, transcriptInMessage: false, peaks: [0.5, 1], duration: 12 },
} satisfies VoiceAttachment;

const setup = (attachments: VoiceAttachment[], transcribed: string | null = "отчёт") => {
	useChatStore.setState({ draft: "Привет", attachments });
	const transcribe = jest.fn().mockResolvedValue(transcribed);
	const removeVoice = jest.fn();
	const insertText = jest.fn();
	const { result } = renderHook(() => useTranscribeVoice({ transcribe, removeVoice, insertText }));
	return { transcribeVoice: result.current, removeVoice, insertText };
};

describe("useTranscribeVoice", () => {
	it("inserts the transcript and removes the voice message with the transcript kept for undo", async () => {
		const { transcribeVoice, insertText, removeVoice } = setup([voice]);

		await act(() => transcribeVoice(voice));

		expect(insertText).toHaveBeenCalledWith("отчёт");
		expect(removeVoice).toHaveBeenCalledWith({
			...voice,
			voice: { ...voice.voice, transcript: "отчёт" },
		});
	});

	it("drops the transcript of a voice message removed while it was being transcribed", async () => {
		const { transcribeVoice, insertText, removeVoice } = setup([]);

		await act(() => transcribeVoice(voice));

		expect(insertText).not.toHaveBeenCalled();
		expect(removeVoice).not.toHaveBeenCalled();
	});

	it("leaves the voice message untranscribed when transcription fails", async () => {
		const { transcribeVoice, insertText, removeVoice } = setup([voice], null);

		await act(() => transcribeVoice(voice));

		expect(insertText).not.toHaveBeenCalled();
		expect(removeVoice).not.toHaveBeenCalled();
	});
});
