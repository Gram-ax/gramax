import { getExecutingEnvironment } from "@app/resolveModule/env";
import type ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import { useGetApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import type { AttachFiles } from "@ext/agent/components/hooks/useAttachFiles";
import { useAgentChatHealthcheck } from "@ext/agent/components/store/AgentChatHealthcheckStore";
import { useAgentChatIsOpen } from "@ext/agent/components/store/AgentChatIsOpenStore";
import useChatStore from "@ext/agent/components/store/ChatStore";
import { DictationRecorder, type VoiceRecording } from "@ext/agent/components/utils/dictationRecorder";
import { fetchStoredAttachment } from "@ext/agent/components/utils/fetchStoredAttachment";
import { agentConfig } from "@ext/agent/core/agentConfig";
import type { StoredAttachment, VoiceMessageInfo } from "@ext/agent/core/attachmentStore";
import { AgentLlmAdapter } from "@ext/agent/llm/agentLlmAdapter";
import { Transcriber } from "@ext/agent/mcp/utils/transcriber";
import t from "@ext/localization/locale/translate";
import { traced } from "@ext/loggers/opentelemetry";
import { useCallback, useEffect, useRef, useState } from "react";
import { type ManagedAgentLlmEndpoint, useManagedAgentEndpoint } from "./useManagedAgentEndpoint";

export type DictationState = "idle" | "starting" | "recording" | "saving";

export type Dictation = {
	available: boolean;
	transcriptionAvailable: boolean;
	state: DictationState;
	levels: readonly number[] | null;
	recordedBytes: number;
	maxRecordingBytes: number;
	limitReached: boolean;
	unsavedRecording: boolean;
	error: string | null;
	transcribingPaths: string[];
	start: () => Promise<void>;
	stop: () => Promise<void>;
	retrySave: () => Promise<void>;
	discardUnsaved: () => void;
	dismissLimitReached: () => void;
	transcribe: (attachment: StoredAttachment) => Promise<string | null>;
	cancel: () => void;
	clearError: () => void;
};

const connectTranscriber = (endpoint: ManagedAgentLlmEndpoint, signal: AbortSignal) =>
	Transcriber.connect(new AgentLlmAdapter(endpoint), endpoint.audioUrl, signal);

const toAccessKey = (endpoint: ManagedAgentLlmEndpoint): string =>
	[endpoint.kind, endpoint.audioUrl, endpoint.kind === "enterprise" ? endpoint.token : ""].join("\n");

const useDictationTranscriber = (endpoint: ManagedAgentLlmEndpoint | null) => {
	const { status } = useAgentChatHealthcheck();
	const [checked, setChecked] = useState<{ accessKey: string; transcriber: Transcriber } | null>(null);
	const checkedEndpoint = status === "available" && getExecutingEnvironment() !== "docportal" ? endpoint : null;
	const accessKey = checkedEndpoint && toAccessKey(checkedEndpoint);
	const endpointRef = useRef(checkedEndpoint);
	endpointRef.current = checkedEndpoint;

	useEffect(() => {
		const current = endpointRef.current;
		setChecked(null);
		if (!accessKey || !current) return;
		const controller = new AbortController();
		traced("agent-dictation-healthcheck", { omitResult: true }, () =>
			connectTranscriber(current, controller.signal),
		)
			.then((transcriber) => {
				if (transcriber && !controller.signal.aborted) setChecked({ accessKey, transcriber });
			})
			.catch(() => undefined);
		return () => controller.abort();
	}, [accessKey]);

	return checked?.accessKey === accessKey ? checked.transcriber : undefined;
};

const toStartErrorText = (error: unknown): string =>
	error instanceof DOMException && error.name === "NotAllowedError"
		? t("agent.dictation.microphone-denied")
		: t("agent.dictation.failed");

type TranscribeAttachmentArgs = {
	apiUrlCreator: ApiUrlCreator;
	sessionId: string;
	endpoint: ManagedAgentLlmEndpoint;
	attachment: StoredAttachment;
	signal: AbortSignal;
};

const transcribeAttachment = async ({
	apiUrlCreator,
	sessionId,
	endpoint,
	attachment,
	signal,
}: TranscribeAttachmentArgs): Promise<string> => {
	const blob = await fetchStoredAttachment(apiUrlCreator, sessionId, attachment);
	if (!blob) throw new Error("the recording could not be loaded");
	const transcriber = await connectTranscriber(endpoint, signal);
	if (!transcriber) throw new Error("transcription is not configured on the server");
	const bytes = new Uint8Array(await blob.arrayBuffer());
	const { text } = await transcriber.transcribeFile(
		{ filename: attachment.originalFilename, bytes, mime: blob.type },
		{},
	);
	const transcript = text.trim();
	if (!transcript) throw new Error("nothing was recognized in the recording");
	return transcript;
};

const toVoiceInfo = ({ peaks, duration }: VoiceRecording): VoiceMessageInfo => ({
	transcript: null,
	transcriptInMessage: false,
	peaks,
	duration,
});

const SIZE_RESERVE_BYTES = 256 * 1024;
const toRecordingLimit = (maxFileSize: number) => maxFileSize - SIZE_RESERVE_BYTES;

const FALLBACK_RECORDING_LIMIT = toRecordingLimit(agentConfig.fallbackVoiceMessageBytes);

const useWarnBeforeUnload = (active: boolean) => {
	useEffect(() => {
		if (!active) return;
		const warn = (event: BeforeUnloadEvent) => event.preventDefault();
		window.addEventListener("beforeunload", warn);
		return () => window.removeEventListener("beforeunload", warn);
	}, [active]);
};

export const useDictation = ({ attachFiles }: AttachFiles): Dictation => {
	const getApiUrlCreator = useGetApiUrlCreator();
	const isChatOpen = useAgentChatIsOpen();
	const { endpoint } = useManagedAgentEndpoint();
	const transcriber = useDictationTranscriber(endpoint);
	const recordingFormat = transcriber && DictationRecorder.selectFormat(transcriber);
	const [state, setState] = useState<DictationState>("idle");
	const [levels, setLevels] = useState<readonly number[] | null>(null);
	const [recordedBytes, setRecordedBytes] = useState(0);
	const [maxRecordingBytes, setMaxRecordingBytes] = useState(FALLBACK_RECORDING_LIMIT);
	const [limitReached, setLimitReached] = useState(false);
	const [unsaved, setUnsaved] = useState<VoiceRecording | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [transcribingPaths, setTranscribingPaths] = useState<string[]>([]);
	const recorderRef = useRef<DictationRecorder | null>(null);
	const pendingStartRef = useRef<AbortController | null>(null);
	const transcriptionsRef = useRef(new Set<AbortController>());

	const save = useCallback(
		async (recording: VoiceRecording) => {
			setState("saving");
			const saved = await attachFiles([recording.file], toVoiceInfo(recording));
			setUnsaved(saved.length ? null : recording);
			setState("idle");
		},
		[attachFiles],
	);

	const finish = useCallback(
		async (recorder: DictationRecorder) => {
			if (recorderRef.current !== recorder) return;
			recorderRef.current = null;
			setLevels(null);
			setRecordedBytes(0);
			setState("saving");
			try {
				await save(await recorder.stop());
			} catch {
				setError(t("agent.dictation.failed"));
				setState("idle");
			}
		},
		[save],
	);
	const finishRef = useRef(finish);
	finishRef.current = finish;

	const start = useCallback(async () => {
		if (
			!isChatOpen ||
			state !== "idle" ||
			pendingStartRef.current ||
			recorderRef.current ||
			unsaved ||
			!recordingFormat
		)
			return;
		const controller = new AbortController();
		pendingStartRef.current = controller;
		setState("starting");
		setError(null);
		setLimitReached(false);
		setMaxRecordingBytes(toRecordingLimit(transcriber.maxFileSize));
		try {
			const recorder = await traced("agent-dictation-start", { omitResult: true }, () =>
				DictationRecorder.start(
					recordingFormat,
					{
						onSizeChange: setRecordedBytes,
						onEnd: (ended) => void finishRef.current(ended),
					},
					controller.signal,
				),
			);
			if (controller.signal.aborted) {
				recorder.dispose();
				return;
			}
			recorderRef.current = recorder;
			setLevels(recorder.levels);
			setState("recording");
		} catch (e) {
			if (!controller.signal.aborted) {
				setError(toStartErrorText(e));
				setState("idle");
			}
		} finally {
			pendingStartRef.current = null;
		}
	}, [isChatOpen, recordingFormat, state, transcriber, unsaved]);

	const stop = useCallback(async () => {
		if (recorderRef.current) await finish(recorderRef.current);
	}, [finish]);

	useEffect(() => {
		if (recordedBytes < maxRecordingBytes) return;
		setLimitReached(true);
		void stop();
	}, [recordedBytes, maxRecordingBytes, stop]);

	const dismissLimitReached = useCallback(() => setLimitReached(false), []);

	const retrySave = useCallback(async () => {
		if (unsaved) await save(unsaved);
	}, [save, unsaved]);

	const discardUnsaved = useCallback(() => setUnsaved(null), []);

	const cancel = useCallback(() => {
		pendingStartRef.current?.abort();
		recorderRef.current?.dispose();
		recorderRef.current = null;
		setLevels(null);
		setRecordedBytes(0);
		setState("idle");
	}, []);

	const transcribe = useCallback(
		async (attachment: StoredAttachment): Promise<string | null> => {
			const sessionId = useChatStore.getState().activeSessionId;
			if (!endpoint || !sessionId) return null;
			const { storagePath } = attachment;
			const controller = new AbortController();
			transcriptionsRef.current.add(controller);
			setTranscribingPaths((paths) => [...paths, storagePath]);

			try {
				const text = await traced("agent-dictation-transcribe", { omitResult: true }, () =>
					transcribeAttachment({
						apiUrlCreator: getApiUrlCreator(),
						sessionId,
						endpoint,
						attachment,
						signal: controller.signal,
					}),
				);
				return controller.signal.aborted ? null : text;
			} catch {
				if (!controller.signal.aborted) setError(t("agent.dictation.failed"));
				return null;
			} finally {
				transcriptionsRef.current.delete(controller);
				setTranscribingPaths((paths) => paths.filter((path) => path !== storagePath));
			}
		},
		[endpoint, getApiUrlCreator],
	);

	const clearError = useCallback(() => setError(null), []);

	useEffect(() => {
		if (isChatOpen) return;
		if (pendingStartRef.current) {
			pendingStartRef.current.abort();
			setState("idle");
		}
		if (recorderRef.current) void finishRef.current(recorderRef.current);
	}, [isChatOpen]);

	useEffect(() => {
		const transcriptions = transcriptionsRef.current;
		return () => {
			pendingStartRef.current?.abort();
			if (recorderRef.current) void finishRef.current(recorderRef.current);
			for (const controller of transcriptions) controller.abort();
		};
	}, []);

	useWarnBeforeUnload(state !== "idle" || unsaved !== null);

	return {
		available: !!recordingFormat,
		transcriptionAvailable: !!transcriber,
		state,
		levels,
		recordedBytes,
		maxRecordingBytes,
		limitReached,
		unsavedRecording: unsaved !== null,
		error,
		transcribingPaths,
		start,
		stop,
		retrySave,
		discardUnsaved,
		dismissLimitReached,
		transcribe,
		cancel,
		clearError,
	};
};
