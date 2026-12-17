/**
 * @jest-environment node
 */

jest.mock("../../core/agentMode", () => ({ getAgentMode: () => "full" }));

import { agentConfig } from "../../core/agentConfig";
import type { AgentAttachmentInput } from "../../core/attachmentStore";
import { AgentLlmAdapter } from "../../llm/agentLlmAdapter";
import type { AgentLlmEndpoint } from "../../llm/agentLlmEndpoint";
import { MCP_PROMPT_MAP } from "../../prompts/mcpPromptMap";
import { AgentFileHandler } from "../parser/agentFileHandler";
import type { ToolExecutionContext } from "../tool";
import { runTranscribeAudio } from "./transcribeAudio";

const ATTACHMENT_NAMES = ["a.mp3", "meeting.mp3", "note.m4a", "notes.txt", "long.mp3"];
const attachment = (name: string) => `@attachments/a${ATTACHMENT_NAMES.indexOf(name) + 1}`;
const attachmentHandles = () => {
	const handles = new AgentFileHandler();
	for (const name of ATTACHMENT_NAMES)
		handles.attach({ originalFilename: name, storagePath: name, size: 0, mime: "" });
	return handles;
};
const SAVED_ATTACHMENT = `@attachments/a${ATTACHMENT_NAMES.length + 1}`;

const AUDIO_URL = "https://ges.example.com/ai-agent/audio";
const HEALTHCHECK_URL = `${AUDIO_URL}/healthcheck`;
const TRANSCRIBE_URL = `${AUDIO_URL}/transcribe`;

const ENDPOINT: AgentLlmEndpoint = {
	kind: "enterprise",
	url: "https://ges.example.com/ai-agent/chat",
	audioUrl: AUDIO_URL,
	token: "ges-token",
	model: "0",
	modelType: "openai",
	modelName: "gpt",
	protocol: "openai-completions",
};

const LIMITS = {
	type: "ok",
	supportsUrl: true,
	supportsDiarization: true,
	maxFileSize: 1024,
	allowedMimeTypes: ["audio/mpeg", "video/mp4"],
};

type Route = { status?: number; body?: unknown; headers?: Record<string, string> };

const json = ({ status = 200, body, headers }: Route) =>
	new Response(typeof body === "string" ? body : JSON.stringify(body), {
		status,
		headers: { "Content-Type": "application/json", ...headers },
	});

const mockFetch = (routes: Record<string, Route | (() => Response)>) => {
	const fetchMock = jest.fn(async (input: RequestInfo | URL) => {
		const route = routes[String(input)];
		if (!route) throw new Error(`Unexpected request: ${String(input)}`);
		return typeof route === "function" ? route() : json(route);
	});
	global.fetch = fetchMock as unknown as typeof fetch;
	return fetchMock;
};

const requestTo = (fetchMock: jest.Mock, url: string) =>
	fetchMock.mock.calls.find(([input]) => String(input) === url)?.[1] as RequestInit | undefined;

const createContext = (options: {
	input: unknown;
	files?: Record<string, number[]>;
	endpoint?: AgentLlmEndpoint;
	signal?: AbortSignal;
}) =>
	({
		input: options.input,
		app: {
			agentManager: {
				sessions: { fileHandles: attachmentHandles },
				attachments: {
					put: jest.fn(async (_sessionId: string, inputs: AgentAttachmentInput[]) =>
						inputs.map(({ name, size, mime }) => ({
							originalFilename: name,
							storagePath: name,
							size,
							mime,
						})),
					),
					read: jest.fn(async (_sessionId: string, name: string) =>
						options.files?.[name] ? { filename: name, bytes: Uint8Array.from(options.files[name]) } : null,
					),
				},
			},
		},
		sessionId: "sess-1",
		llmClient: { adapter: new AgentLlmAdapter(options.endpoint ?? ENDPOINT) },
		signal: options.signal,
	}) as unknown as ToolExecutionContext;

const originalFetch = global.fetch;

afterEach(() => {
	global.fetch = originalFetch;
});

describe("runTranscribeAudio", () => {
	it("fails without calling the server for a direct endpoint", async () => {
		const fetchMock = mockFetch({});
		const context = createContext({
			input: { attachmentItemPath: attachment("a.mp3") },
			endpoint: {
				kind: "direct",
				url: "https://direct.example.com",
				apiKey: "k",
				protocol: "openai-completions",
			},
		});

		const result = await runTranscribeAudio(context);

		expect(result.ok).toBe(false);
		expect(result.error).toContain("only through Gramax Enterprise Server");
		expect(fetchMock).not.toHaveBeenCalled();
	});

	it.each([
		["transcription is off on the AI server", 503],
		["the audio endpoint is not deployed", 404],
	])("fails as not configured when %s", async (_, status) => {
		const fetchMock = mockFetch({ [HEALTHCHECK_URL]: { status, body: { type: "not_enabled" } } });

		const result = await runTranscribeAudio(createContext({ input: { attachmentItemPath: attachment("a.mp3") } }));

		expect(result.ok).toBe(false);
		expect(result.error).toContain("not configured on the server");
		expect(requestTo(fetchMock, TRANSCRIBE_URL)).toBeUndefined();
	});

	it("uploads an attachment as multipart with credentials, language and the abort signal", async () => {
		const fetchMock = mockFetch({
			[HEALTHCHECK_URL]: { body: LIMITS },
			[TRANSCRIBE_URL]: { body: { text: "привет", language: "ru", duration: 2.5 } },
		});
		const signal = new AbortController().signal;
		const context = createContext({
			input: { attachmentItemPath: attachment("meeting.mp3"), language: "ru" },
			files: { "meeting.mp3": [1, 2, 3] },
			signal,
		});

		const result = await runTranscribeAudio(context);

		expect(result).toMatchObject({
			ok: true,
			data: { attachmentItemPath: SAVED_ATTACHMENT, text: "привет", language: "ru" },
		});
		const request = requestTo(fetchMock, TRANSCRIBE_URL);
		expect(request).toMatchObject({
			method: "POST",
			signal,
			headers: { Authorization: "Bearer ges-token", Accept: "application/json" },
		});
		expect(request?.headers).not.toHaveProperty("Content-Type");
		const form = request?.body as FormData;
		const file = form.get("file") as File;
		expect(file.name).toBe("meeting.mp3");
		expect(file.type).toBe("audio/mpeg");
		expect(new Uint8Array(await file.arrayBuffer())).toEqual(Uint8Array.from([1, 2, 3]));
		expect(form.get("language")).toBe("ru");
	});

	it("saves the transcript as a session attachment", async () => {
		mockFetch({
			[HEALTHCHECK_URL]: { body: LIMITS },
			[TRANSCRIBE_URL]: { body: { text: "привет" } },
		});
		const context = createContext({
			input: { attachmentItemPath: attachment("meeting.mp3") },
			files: { "meeting.mp3": [1] },
		});

		await runTranscribeAudio(context);

		expect(context.app.agentManager.attachments.put).toHaveBeenCalledWith("sess-1", [
			{
				name: "meeting-transcript.md",
				mime: "text/markdown",
				size: Buffer.byteLength("привет"),
				content: "привет",
				contentEncoding: "utf-8",
			},
		]);
	});

	it("sends diarize and the speaker count as multipart fields", async () => {
		const fetchMock = mockFetch({
			[HEALTHCHECK_URL]: { body: LIMITS },
			[TRANSCRIBE_URL]: { body: { text: "привет" } },
		});

		await runTranscribeAudio(
			createContext({
				input: { attachmentItemPath: attachment("meeting.mp3"), diarize: true, numSpeakers: 3 },
				files: { "meeting.mp3": [1] },
			}),
		);

		const form = requestTo(fetchMock, TRANSCRIBE_URL)?.body as FormData;
		expect(form.get("diarize")).toBe("true");
		expect(form.get("numSpeakers")).toBe("3");
	});

	it("sends diarize and the speaker count in the json body for a url", async () => {
		const fetchMock = mockFetch({
			[HEALTHCHECK_URL]: { body: LIMITS },
			[TRANSCRIBE_URL]: { body: { text: "hello" } },
		});

		await runTranscribeAudio(
			createContext({
				input: { attachmentItemPath: "https://files.example.com/rec.mp4", diarize: true, numSpeakers: 2 },
			}),
		);

		expect(JSON.parse(requestTo(fetchMock, TRANSCRIBE_URL)?.body as string)).toEqual({
			url: "https://files.example.com/rec.mp4",
			diarize: true,
			numSpeakers: 2,
		});
	});

	it.each([
		["the server cannot diarize", false],
		["the server does not report diarization support", undefined],
	])("rejects diarization without uploading the file when %s", async (_, supportsDiarization) => {
		const fetchMock = mockFetch({ [HEALTHCHECK_URL]: { body: { ...LIMITS, supportsDiarization } } });

		const result = await runTranscribeAudio(
			createContext({
				input: { attachmentItemPath: attachment("meeting.mp3"), diarize: true },
				files: { "meeting.mp3": [1] },
			}),
		);

		expect(result.ok).toBe(false);
		expect(result.error).toContain("diarization is not supported");
		expect(requestTo(fetchMock, TRANSCRIBE_URL)).toBeUndefined();
	});

	it("does not ask for diarization unless the agent requested it", async () => {
		const fetchMock = mockFetch({
			[HEALTHCHECK_URL]: { body: LIMITS },
			[TRANSCRIBE_URL]: { body: { text: "привет" } },
		});

		await runTranscribeAudio(
			createContext({ input: { attachmentItemPath: attachment("meeting.mp3") }, files: { "meeting.mp3": [1] } }),
		);

		const form = requestTo(fetchMock, TRANSCRIBE_URL)?.body as FormData;
		expect(form.has("diarize")).toBe(false);
		expect(form.has("numSpeakers")).toBe(false);
	});

	it("ignores the speaker count unless diarization is on", async () => {
		const fetchMock = mockFetch({
			[HEALTHCHECK_URL]: { body: LIMITS },
			[TRANSCRIBE_URL]: { body: { text: "hello" } },
		});

		await runTranscribeAudio(
			createContext({
				input: { attachmentItemPath: "https://files.example.com/rec.mp4", diarize: false, numSpeakers: 2 },
			}),
		);

		expect(JSON.parse(requestTo(fetchMock, TRANSCRIBE_URL)?.body as string)).toEqual({
			url: "https://files.example.com/rec.mp4",
		});
	});

	it("saves the transcript split by speakers with timecodes when the server sent segments", async () => {
		mockFetch({
			[HEALTHCHECK_URL]: { body: LIMITS },
			[TRANSCRIBE_URL]: {
				body: {
					text: "Привет. Здравствуйте.",
					segments: [
						{ speaker: "speaker_0", start: 0.5, end: 1.5, text: "Привет." },
						{ speaker: "speaker_1", start: 2, end: 3, text: "Здравствуйте." },
					],
				},
			},
		});
		const context = createContext({
			input: { attachmentItemPath: attachment("meeting.mp3") },
			files: { "meeting.mp3": [1] },
		});

		const result = await runTranscribeAudio(context);

		const transcript = "**Спикер 1** [00:00:00]\nПривет.\n\n**Спикер 2** [00:00:02]\nЗдравствуйте.";
		expect(result).toMatchObject({ ok: true, data: { text: transcript } });
		expect(context.app.agentManager.attachments.put).toHaveBeenCalledWith("sess-1", [
			expect.objectContaining({ content: transcript, size: Buffer.byteLength(transcript) }),
		]);
	});

	it("returns the attachment and its chunks instead of a transcript too large for one answer", async () => {
		const text = "x".repeat(agentConfig.readMaxChars + 1);
		mockFetch({
			[HEALTHCHECK_URL]: { body: LIMITS },
			[TRANSCRIBE_URL]: { body: { text } },
		});

		const result = await runTranscribeAudio(
			createContext({ input: { attachmentItemPath: attachment("long.mp3") }, files: { "long.mp3": [1] } }),
		);

		expect(result.ok).toBe(true);
		expect(result.data).toMatchObject({
			attachmentItemPath: SAVED_ATTACHMENT,
			message: MCP_PROMPT_MAP.textAttachment.tooLarge,
			headings: [{ id: "chunk~1" }, { id: "chunk~2" }],
		});
		expect(result.data).not.toHaveProperty("text");
	});

	it("passes a url to the server when it can download by url", async () => {
		const fetchMock = mockFetch({
			[HEALTHCHECK_URL]: { body: LIMITS },
			[TRANSCRIBE_URL]: { body: { text: "hello", language: "en" } },
		});

		const result = await runTranscribeAudio(
			createContext({ input: { attachmentItemPath: "https://files.example.com/rec.mp4", language: "en" } }),
		);

		expect(result).toMatchObject({
			ok: true,
			data: { attachmentItemPath: SAVED_ATTACHMENT, text: "hello", language: "en" },
		});
		const request = requestTo(fetchMock, TRANSCRIBE_URL);
		expect(request?.headers).toMatchObject({ "Content-Type": "application/json" });
		expect(JSON.parse(request?.body as string)).toEqual({
			url: "https://files.example.com/rec.mp4",
			language: "en",
		});
	});

	it("downloads a url itself and takes the mime type from the download response when the server cannot", async () => {
		const fetchMock = mockFetch({
			[HEALTHCHECK_URL]: { body: { ...LIMITS, supportsUrl: false } },
			"https://files.example.com/download": () =>
				new Response(Uint8Array.from([7, 8]), { headers: { "Content-Type": "audio/mpeg" } }),
			[TRANSCRIBE_URL]: { body: { text: "downloaded" } },
		});

		const result = await runTranscribeAudio(
			createContext({ input: { attachmentItemPath: "https://files.example.com/download" } }),
		);

		expect(result).toMatchObject({ ok: true, data: { text: "downloaded" } });
		const form = requestTo(fetchMock, TRANSCRIBE_URL)?.body as FormData;
		const file = form.get("file") as File;
		expect(file.type).toBe("audio/mpeg");
	});

	it("sends the first alias of the extension that the server allows", async () => {
		const fetchMock = mockFetch({
			[HEALTHCHECK_URL]: { body: { ...LIMITS, allowedMimeTypes: ["audio/x-m4a"] } },
			[TRANSCRIBE_URL]: { body: { text: "voice note" } },
		});

		const result = await runTranscribeAudio(
			createContext({ input: { attachmentItemPath: attachment("note.m4a") }, files: { "note.m4a": [1] } }),
		);

		expect(result).toMatchObject({ ok: true, data: { text: "voice note" } });
		const form = requestTo(fetchMock, TRANSCRIBE_URL)?.body as FormData;
		expect((form.get("file") as File).type).toBe("audio/x-m4a");
	});

	it("rejects a file above the server size limit without uploading it", async () => {
		const fetchMock = mockFetch({ [HEALTHCHECK_URL]: { body: { ...LIMITS, maxFileSize: 2 } } });

		const result = await runTranscribeAudio(
			createContext({ input: { attachmentItemPath: attachment("a.mp3") }, files: { "a.mp3": [1, 2, 3] } }),
		);

		expect(result.ok).toBe(false);
		expect(result.error).toContain("file exceeds");
		expect(requestTo(fetchMock, TRANSCRIBE_URL)).toBeUndefined();
	});

	it("rejects a format the server does not accept without uploading it", async () => {
		const fetchMock = mockFetch({ [HEALTHCHECK_URL]: { body: LIMITS } });

		const result = await runTranscribeAudio(
			createContext({ input: { attachmentItemPath: attachment("notes.txt") }, files: { "notes.txt": [1] } }),
		);

		expect(result.ok).toBe(false);
		expect(result.error).toContain("unsupported audio format: notes.txt");
		expect(requestTo(fetchMock, TRANSCRIBE_URL)).toBeUndefined();
	});

	it("reports the server error code and message", async () => {
		mockFetch({
			[HEALTHCHECK_URL]: { body: LIMITS },
			[TRANSCRIBE_URL]: {
				status: 400,
				body: { error: { code: "provider_rejected", message: "Audio too short" } },
			},
		});

		const result = await runTranscribeAudio(
			createContext({ input: { attachmentItemPath: attachment("a.mp3") }, files: { "a.mp3": [1] } }),
		);

		expect(result.ok).toBe(false);
		expect(result.error).toBe("Failed to transcribe audio: 400 provider_rejected: Audio too short");
	});

	it("fails when the healthcheck response has an unexpected shape", async () => {
		mockFetch({ [HEALTHCHECK_URL]: { body: { type: "ok" } } });

		const result = await runTranscribeAudio(
			createContext({ input: { attachmentItemPath: attachment("a.mp3") }, files: { "a.mp3": [1] } }),
		);

		expect(result.ok).toBe(false);
		expect(result.error).toContain("unexpected transcription healthcheck response");
	});
});
