import type { AiProvider, GramaxAiOptions } from "@ext/ai/models/types";
import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import { gramaxIssuesLink } from "@ext/errorHandlers/model/links";
import t from "@ext/localization/locale/translate";
import {
	AudioProcessingApiClient,
	type CheckAuthResponse,
	type CheckResponse,
	type GenerateResponse,
	type PrettifyResponse,
	type RequestOptions,
	TextGenerationApiClient,
	type TranscribeRequest,
	type TranscribeResponse,
} from "@ics/gx-vector-search";

class DefaultGramaxAi implements AiProvider {
	private _textGenApiClient: TextGenerationApiClient;
	private _audioApiClient: AudioProcessingApiClient;

	constructor(private _options: GramaxAiOptions) {
		if (!this._options.apiUrl) return;
		this._textGenApiClient = new TextGenerationApiClient({
			baseUrl: this._options.apiUrl,
			apiKey: this._options.token,
			meta: this._options.meta,
		});

		this._audioApiClient = new AudioProcessingApiClient({
			baseUrl: this._options.apiUrl,
			apiKey: this._options.token,
			meta: this._options.meta,
		});
	}

	async generateText(command: string): Promise<string> {
		const res = await this._errorHandler<GenerateResponse>(
			async () => await this._textGenApiClient.generate({ command: { text: command } }, {}),
		);

		return res?.text;
	}

	async prettifyText(command: string, text: string): Promise<string> {
		const res = await this._errorHandler<PrettifyResponse>(
			async () =>
				await this._textGenApiClient.prettify({
					command: { text: command },
					text,
				}),
		);

		return res?.text;
	}

	async transcribe(request: TranscribeRequest, options?: RequestOptions): Promise<TranscribeResponse> {
		return await this._errorHandler<TranscribeResponse>(
			async () => await this._audioApiClient.transcribe(request, options),
		);
	}

	async checkServer(): Promise<CheckResponse> {
		return await this._textGenApiClient.checkServer();
	}

	async checkAuth(): Promise<CheckAuthResponse> {
		return await this._textGenApiClient.checkAuth();
	}

	private async _errorHandler<T>(callback: () => Promise<T>) {
		try {
			return await callback();
		} catch (error) {
			throw new DefaultError(
				t("ai.responseError.body"),
				error,
				{ messageTemplate: { key: "ai.responseError.body", values: { issue: gramaxIssuesLink } } },
				false,
				t("ai.responseError.title"),
			);
		}
	}
}

export default DefaultGramaxAi;
