import { agentConfig } from "../core/agentConfig";
import { AgentError, AgentErrorType, isAgentError } from "../core/agentError";
import type { AgentLlmAdapter } from "./agentLlmAdapter";
import { buildLlmResponseError, isRetryableLlmResponse } from "./agentLlmChatError";
import type { AgentLlmRequestBody, ChatCompletionUsage, ChatIterationResult } from "./agentLlmContracts";
import type { AgentLlmProtocol } from "./agentLlmProtocol";
import { fetchAgentServer } from "./agentServerFetch";

export class AgentLlmChat {
	constructor(private readonly _protocol: AgentLlmProtocol) {}

	async streamIteration(
		adapter: AgentLlmAdapter,
		requestBody: AgentLlmRequestBody,
		onContentDelta: (piece: string) => void,
		signal?: AbortSignal,
		onUsage?: (usage: ChatCompletionUsage) => void,
	): Promise<ChatIterationResult> {
		const finishReasons: (string | null)[] = [];
		for (let attempt = 0; attempt <= agentConfig.emptyResponseRetries; attempt++) {
			const result = await this._streamRetryingTransientErrors(
				adapter,
				requestBody,
				onContentDelta,
				signal,
				onUsage,
			);
			if (!isEmptyResponse(result)) return result;
			finishReasons.push(result.finish_reason);
		}
		throw new AgentError(
			AgentErrorType.EmptyResponse,
			`Empty response from model after ${finishReasons.length} attempts, finish_reason: ${finishReasons.map((reason) => reason ?? "none").join(", ")}`,
		);
	}

	private async _streamRetryingTransientErrors(
		adapter: AgentLlmAdapter,
		requestBody: AgentLlmRequestBody,
		onContentDelta: (piece: string) => void,
		signal?: AbortSignal,
		onUsage?: (usage: ChatCompletionUsage) => void,
	): Promise<ChatIterationResult> {
		for (let retry = 0; ; retry++) {
			let contentShown = false;
			const showContent = (piece: string) => {
				contentShown = true;
				onContentDelta(piece);
			};
			try {
				return await this._streamOnce(adapter, requestBody, showContent, signal, onUsage);
			} catch (error) {
				if (!(error instanceof RetryableLlmError)) throw error;
				const canRetry = !contentShown && !signal?.aborted && retry < agentConfig.transientErrorRetries;
				if (!canRetry) throw error.error;
				await waitBeforeRetry(retry, signal);
			}
		}
	}

	private async _streamOnce(
		adapter: AgentLlmAdapter,
		requestBody: AgentLlmRequestBody,
		onContentDelta: (piece: string) => void,
		signal?: AbortSignal,
		onUsage?: (usage: ChatCompletionUsage) => void,
	): Promise<ChatIterationResult> {
		if (!adapter.isAuthenticationConfigured()) {
			throw new AgentError(AgentErrorType.Unauthorized, "API key is not configured for the AI service.");
		}

		let response: Response;
		try {
			const requestInit: RequestInit = {
				method: "POST",
				signal,
				credentials: adapter.credentials,
				headers: adapter.getHeaders(),
				body: JSON.stringify(requestBody.body),
			};
			response = await fetchAgentServer(adapter.endpoint, adapter.url, requestInit);
		} catch (error) {
			throw new RetryableLlmError(new AgentError(AgentErrorType.NetworkError, errorMessage(error)));
		}

		if (!response.ok) {
			const error = await buildLlmResponseError(response, this._protocol, adapter.endpoint.kind);
			if (isRetryableLlmResponse(response.status, error)) throw new RetryableLlmError(error);
			throw error;
		}

		if (!response.body) return { content: null, finish_reason: null };

		try {
			return await this._protocol
				.createStreamHandler()
				.collectStreamResult(response.body, onContentDelta, { signal, onUsage });
		} catch (error) {
			if (isNetworkError(error)) throw new RetryableLlmError(error);
			throw error;
		}
	}
}

class RetryableLlmError extends Error {
	constructor(readonly error: AgentError) {
		super(error.message);
	}
}

const isNetworkError = (error: unknown): boolean =>
	isAgentError(error) && error.errorType === AgentErrorType.NetworkError;

const errorMessage = (error: unknown): string => (error instanceof Error ? error.message : String(error));

const waitBeforeRetry = (retry: number, signal?: AbortSignal): Promise<void> =>
	new Promise((resolve) => {
		const done = () => {
			clearTimeout(timer);
			signal?.removeEventListener("abort", done);
			resolve();
		};
		const timer = setTimeout(done, agentConfig.transientRetryBaseDelayMs * 2 ** retry);
		signal?.addEventListener("abort", done, { once: true });
	});

const isEmptyResponse = ({ content, tool_calls }: ChatIterationResult): boolean =>
	!tool_calls?.length && !content?.trim();
