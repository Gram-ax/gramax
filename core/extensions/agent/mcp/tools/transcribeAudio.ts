import { fail, ok, type ToolExecutionContext, type ToolExecutionResult } from "../tool";
import { Attachment } from "../utils/attachment";
import { type TranscribeOptions, Transcriber } from "../utils/transcriber";

type TranscribeAudioInput = TranscribeOptions & { attachmentItemPath: string };

export async function runTranscribeAudio(context: ToolExecutionContext): Promise<ToolExecutionResult> {
	const { input, llmClient, signal } = context;
	const { attachmentItemPath, ...options } = input as TranscribeAudioInput;
	if (!llmClient) return fail("transcribe_audio: missing execution context");

	const { adapter } = llmClient;
	if (adapter.endpoint.kind === "direct") {
		return fail("Audio transcription is unavailable: it works only through Gramax Enterprise Server");
	}

	try {
		const transcriber = await Transcriber.connect(adapter, adapter.endpoint.audioUrl, signal);
		if (!transcriber) return fail("Audio transcription is unavailable: it is not configured on the server");
		if (options.diarize && !transcriber.supportsDiarization) {
			return fail("Speaker diarization is not supported by the transcription server: transcribe without diarize");
		}

		const parsed = Attachment.parsePath(attachmentItemPath);
		const { text, language } =
			parsed.kind === "url" && transcriber.supportsUrl
				? await transcriber.transcribeUrl(parsed.url, options)
				: await transcriber.transcribeFile(await Attachment.load(parsed, context), options);

		const filename = `${Attachment.baseName(parsed, context) || "audio"}-transcript.md`;
		return ok({ ...(await Attachment.saveText(context, filename, text)), language });
	} catch (e) {
		const msg = e instanceof Error ? e.message : String(e);
		return fail(`Failed to transcribe audio: ${msg}`);
	}
}
