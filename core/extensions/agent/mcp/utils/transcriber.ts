import Path from "@core/FileProvider/Path/Path";
import assert from "assert";
import type { AgentLlmAdapter } from "../../llm/agentLlmAdapter";
import { fetchAgentServer } from "../../llm/agentServerFetch";
import { MCP_PROMPT_MAP } from "../../prompts/mcpPromptMap";

export type TranscribeOptions = {
	language?: string;
	diarize?: boolean;
	numSpeakers?: number;
};

export type TranscriptSegment = { speaker?: string; start: number; end: number; text: string };

export type Transcript = { text: string; language?: string };

export type AudioFile = { filename: string; bytes: Uint8Array; mime?: string };

type TranscriptionLimits = {
	supportsUrl: boolean;
	supportsDiarization: boolean;
	maxFileSize: number;
	allowedMimeTypes: string[];
};

type TranscribeBody = { contentType?: string; body: BodyInit };

type SpeakerSegment = TranscriptSegment & { speaker: string };

type Turn = { speaker: string; start: number; texts: string[] };

export class Transcriber {
	// IANA type first, then the aliases a configured allowedMimeTypes may list instead
	private static readonly _MIME_BY_EXTENSION: Record<string, string[]> = {
		mp3: ["audio/mpeg", "audio/mp3"],
		m4a: ["audio/mp4", "audio/x-m4a", "audio/m4a"],
		wav: ["audio/wav", "audio/x-wav", "audio/wave"],
		flac: ["audio/flac", "audio/x-flac"],
		ogg: ["audio/ogg", "application/ogg"],
		opus: ["audio/opus", "audio/ogg"],
		webm: ["audio/webm", "video/webm"],
		mp4: ["video/mp4", "audio/mp4"],
		mov: ["video/quicktime"],
		avi: ["video/x-msvideo"],
		mkv: ["video/x-matroska"],
	};

	// GES answers 503 when transcription is off on its AI server, and 404 where the endpoint is not deployed
	private static readonly _NOT_ENABLED_STATUSES = [404, 503];

	private constructor(
		private readonly _adapter: AgentLlmAdapter,
		private readonly _audioUrl: string,
		private readonly _limits: TranscriptionLimits,
		private readonly _signal?: AbortSignal,
	) {}

	static async connect(
		adapter: AgentLlmAdapter,
		audioUrl: string,
		signal?: AbortSignal,
	): Promise<Transcriber | undefined> {
		const response = await fetchAgentServer(adapter.endpoint, `${audioUrl}/healthcheck`, {
			method: "GET",
			signal,
			credentials: adapter.credentials,
			headers: { ...adapter.getAuthorizationHeaders(), Accept: "application/json" },
		});
		if (Transcriber._NOT_ENABLED_STATUSES.includes(response.status)) return undefined;
		if (!response.ok) throw new Error(await Transcriber._readErrorMessage(response));

		const { supportsUrl, supportsDiarization, maxFileSize, allowedMimeTypes } =
			(await response.json()) as Partial<TranscriptionLimits>;
		assert(
			typeof supportsUrl === "boolean" && typeof maxFileSize === "number" && Array.isArray(allowedMimeTypes),
			"unexpected transcription healthcheck response",
		);
		const limits = {
			supportsUrl,
			supportsDiarization: supportsDiarization === true,
			maxFileSize,
			allowedMimeTypes,
		};
		return new Transcriber(adapter, audioUrl, limits, signal);
	}

	static format(text: string, segments: TranscriptSegment[] = []): string {
		if (!segments.every(Transcriber._hasSpeaker)) return text;
		const turns = Transcriber._groupTurns(segments);
		if (!turns.length) return text;

		const speakerNumbers = new Map<string, number>();
		return turns
			.map(({ speaker, start, texts }) => {
				if (!speakerNumbers.has(speaker)) speakerNumbers.set(speaker, speakerNumbers.size + 1);
				const label = `${MCP_PROMPT_MAP.transcribeAudio.speaker} ${speakerNumbers.get(speaker)}`;
				return `**${label}** [${Transcriber._formatTime(start)}]\n${texts.join(" ")}`;
			})
			.join("\n\n");
	}

	get supportsUrl(): boolean {
		return this._limits.supportsUrl;
	}

	get supportsDiarization(): boolean {
		return this._limits.supportsDiarization;
	}

	get maxFileSize(): number {
		return this._limits.maxFileSize;
	}

	supportsFileFormat(file: Pick<AudioFile, "filename" | "mime">): boolean {
		return !!this._resolveFileMime(file);
	}

	transcribeUrl(url: string, options: TranscribeOptions): Promise<Transcript> {
		return this._transcribe({
			contentType: "application/json",
			body: JSON.stringify({ url, ...Transcriber._requestOptions(options) }),
		});
	}

	transcribeFile(
		{ filename, bytes, mime: responseMime }: AudioFile,
		options: TranscribeOptions,
	): Promise<Transcript> {
		const { maxFileSize } = this._limits;
		assert(
			bytes.byteLength <= maxFileSize,
			`file exceeds ${Math.floor(maxFileSize / 1024 / 1024)} MB: ${filename}`,
		);

		const mime = this._resolveFileMime({ filename, mime: responseMime });
		assert(mime, `unsupported audio format: ${filename}`);

		const blobBytes = new Uint8Array(bytes.byteLength);
		blobBytes.set(bytes);
		const form = new FormData();
		form.append("file", new Blob([blobBytes], { type: mime }), filename);
		for (const [field, value] of Object.entries(Transcriber._requestOptions(options))) {
			if (value !== undefined) form.append(field, String(value));
		}
		// fetch sets the multipart Content-Type together with its boundary
		return this._transcribe({ body: form });
	}

	private _resolveFileMime({ filename, mime }: Pick<AudioFile, "filename" | "mime">): string | undefined {
		const extensionMimes = Transcriber._MIME_BY_EXTENSION[new Path(filename).extension?.toLowerCase() ?? ""] ?? [];
		return [mime, ...extensionMimes].find(
			(candidate) => candidate && this._limits.allowedMimeTypes.includes(candidate),
		);
	}

	private async _transcribe({ contentType, body }: TranscribeBody): Promise<Transcript> {
		const response = await fetchAgentServer(this._adapter.endpoint, `${this._audioUrl}/transcribe`, {
			method: "POST",
			signal: this._signal,
			credentials: this._adapter.credentials,
			headers: {
				...this._adapter.getAuthorizationHeaders(),
				Accept: "application/json",
				...(contentType && { "Content-Type": contentType }),
			},
			body,
		});
		if (!response.ok) throw new Error(await Transcriber._readErrorMessage(response));

		const { text, segments, language } = (await response.json()) as {
			text: string;
			segments?: TranscriptSegment[];
			language?: string;
		};
		return { text: Transcriber.format(text, segments), language };
	}

	private static _requestOptions({ language, diarize, numSpeakers }: TranscribeOptions): TranscribeOptions {
		return { language, ...(diarize && { diarize, numSpeakers }) };
	}

	private static async _readErrorMessage(response: Response): Promise<string> {
		const text = await response.text();
		const error = Transcriber._parseErrorReply(text);
		if (error) return `${response.status} ${error.code}: ${error.message}`;
		return `${response.status} ${text || response.statusText}`.trim();
	}

	private static _parseErrorReply(text: string): { code: string; message: string } | undefined {
		try {
			const { error } = JSON.parse(text) as { error?: { code?: unknown; message?: unknown } };
			if (typeof error?.code !== "string") return undefined;
			return { code: error.code, message: typeof error.message === "string" ? error.message : "" };
		} catch {
			return undefined;
		}
	}

	private static _hasSpeaker(segment: TranscriptSegment): segment is SpeakerSegment {
		return segment.speaker !== undefined;
	}

	private static _groupTurns(segments: SpeakerSegment[]): Turn[] {
		const turns: Turn[] = [];
		for (const { speaker, start, text } of segments) {
			const trimmed = text.trim();
			if (!trimmed) continue;
			const last = turns.at(-1);
			if (last?.speaker === speaker) last.texts.push(trimmed);
			else turns.push({ speaker, start, texts: [trimmed] });
		}
		return turns;
	}

	private static _formatTime(seconds: number): string {
		const total = Math.floor(seconds);
		return [Math.floor(total / 3600), Math.floor((total % 3600) / 60), total % 60]
			.map((part) => String(part).padStart(2, "0"))
			.join(":");
	}
}
