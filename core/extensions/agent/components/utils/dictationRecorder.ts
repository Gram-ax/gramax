import { readLevel, toPeaks, VOICE_PEAK_COUNT } from "@ext/agent/components/utils/audioPeaks";
import { addWebmDuration } from "@ext/agent/components/utils/webmDuration";
import type { Transcriber } from "@ext/agent/mcp/utils/transcriber";

export type RecordingFormat = {
	recorderMime: string;
	mime: string;
	filename: string;
	addDuration: (blob: Blob, durationSeconds: number) => Promise<Blob>;
};

const RECORDING_FORMATS: RecordingFormat[] = [
	{
		recorderMime: "audio/webm;codecs=opus",
		mime: "audio/webm",
		filename: "voice-message.webm",
		addDuration: addWebmDuration,
	},
	{ recorderMime: "audio/mp4", mime: "audio/mp4", filename: "voice-message.m4a", addDuration: async (blob) => blob },
];

const AUDIO_BITS_PER_SECOND = 32_000;
const CHUNK_INTERVAL_MS = 1000;
const LEVEL_INTERVAL_MS = 50;

export type VoiceRecording = { file: File; peaks: number[]; duration: number };

export type DictationRecorderOptions = {
	onSizeChange: (bytes: number) => void;
	onEnd: (recorder: DictationRecorder) => void;
};

export class DictationRecorder {
	readonly levels: number[] = [];
	private readonly _chunks: Blob[] = [];
	private readonly _startedAt = performance.now();
	private readonly _levelTimer: ReturnType<typeof setInterval>;
	private _bytes = 0;
	private _ended = false;
	private _disposed = false;

	private constructor(
		private readonly _stream: MediaStream,
		private readonly _recorder: MediaRecorder,
		private readonly _audioContext: AudioContext,
		analyser: AnalyserNode,
		private readonly _format: RecordingFormat,
		private readonly _options: DictationRecorderOptions,
	) {
		const samples = new Uint8Array(analyser.fftSize);
		this._levelTimer = setInterval(() => this.levels.push(readLevel(analyser, samples)), LEVEL_INTERVAL_MS);
		_recorder.ondataavailable = (event) => this._addChunk(event.data);
		_recorder.onerror = () => this._end();
		for (const track of _stream.getTracks()) track.addEventListener("ended", () => this._end());
	}

	static selectFormat(transcriber: Transcriber): RecordingFormat | undefined {
		if (
			typeof MediaRecorder === "undefined" ||
			typeof AudioContext === "undefined" ||
			!navigator.mediaDevices?.getUserMedia
		)
			return undefined;
		return RECORDING_FORMATS.find(
			(format) => MediaRecorder.isTypeSupported(format.recorderMime) && transcriber.supportsFileFormat(format),
		);
	}

	static async start(
		format: RecordingFormat,
		options: DictationRecorderOptions,
		signal: AbortSignal,
	): Promise<DictationRecorder> {
		const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
		let audioContext: AudioContext | undefined;
		try {
			signal.throwIfAborted();
			audioContext = new AudioContext();
			const analyser = audioContext.createAnalyser();
			analyser.fftSize = 512;
			audioContext.createMediaStreamSource(stream).connect(analyser);

			const recorder = new MediaRecorder(stream, {
				mimeType: format.recorderMime,
				audioBitsPerSecond: AUDIO_BITS_PER_SECOND,
			});
			recorder.start(CHUNK_INTERVAL_MS);
			return new DictationRecorder(stream, recorder, audioContext, analyser, format, options);
		} catch (error) {
			for (const track of stream.getTracks()) track.stop();
			void audioContext?.close().catch(() => undefined);
			throw error;
		}
	}

	async stop(): Promise<VoiceRecording> {
		try {
			await new Promise<void>((resolve) => {
				if (this._recorder.state === "inactive") return resolve();
				this._recorder.onstop = () => resolve();
				this._recorder.stop();
			});
		} finally {
			this.dispose();
		}
		const duration = (performance.now() - this._startedAt) / 1000;
		return this._toRecording(duration);
	}

	dispose(): void {
		if (this._disposed) return;
		this._disposed = true;
		clearInterval(this._levelTimer);
		try {
			if (this._recorder.state !== "inactive") this._recorder.stop();
		} finally {
			for (const track of this._stream.getTracks()) track.stop();
			void this._audioContext.close().catch(() => undefined);
		}
	}

	private _addChunk(chunk: Blob): void {
		if (!chunk.size || this._disposed) return;
		this._chunks.push(chunk);
		this._bytes += chunk.size;
		this._options.onSizeChange(this._bytes);
	}

	private _end(): void {
		if (this._ended || this._disposed) return;
		this._ended = true;
		this._options.onEnd(this);
	}

	private async _toRecording(duration: number): Promise<VoiceRecording> {
		const { mime, filename, addDuration } = this._format;
		const audio = await addDuration(new Blob(this._chunks, { type: mime }), duration).catch(
			() => new Blob(this._chunks, { type: mime }),
		);
		return {
			file: new File([audio], filename, { type: mime }),
			peaks: toPeaks(this.levels, VOICE_PEAK_COUNT),
			duration,
		};
	}
}
