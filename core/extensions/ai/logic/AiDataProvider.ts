import type Context from "@core/Context/Context";
import { Encoder } from "@ext/encoder/Encoder";
import { Level, logError, trace } from "@ext/loggers/opentelemetry";
import type WorkspaceManager from "@ext/workspace/WorkspaceManager";
import type { AiServerConfig } from "../models/types";

export class AiDataProvider {
	protected _secret = "rJej4ekU2j";

	private _encoder: Encoder;
	private _postfix = "_ai_data";

	constructor(private _wm: WorkspaceManager) {
		this._encoder = new Encoder();
	}

	getEditorAiData(ctx: Context, workspacePath: string): AiServerConfig {
		if (!this._wm.hasWorkspace()) return { apiUrl: "", token: "", instanceName: "" };

		const name = this._getCompleteName(workspacePath);
		if (!ctx.cookie.exist(name)) return { apiUrl: "", token: "", instanceName: "" };
		try {
			return this._decode(ctx.cookie.get(name));
		} catch (error) {
			logError("ai-data-decode-failed", error);
			return { apiUrl: "", token: "", instanceName: "" };
		}
	}

	@trace({ level: Level.Important, omitArgs: true })
	removeEditorAiData(ctx: Context, workspacePath: string) {
		const name = this._getCompleteName(workspacePath);
		if (ctx.cookie.exist(name)) ctx.cookie.remove(name);
	}

	@trace({ level: Level.Important, omitArgs: true })
	setEditorAiData(ctx: Context, workspacePath: string, data: AiServerConfig) {
		const encoded = this._encode(data);
		ctx.cookie.set(this._getCompleteName(workspacePath), encoded);
	}

	private _encode(data: AiServerConfig) {
		return this._encoder.encode([JSON.stringify(data)], this._secret);
	}

	private _decode(ticket: string): AiServerConfig {
		const data = this._encoder.decode(this._secret, ticket);
		try {
			return JSON.parse(data[0]);
		} catch (e) {
			throw new Error(`Encoded data is malformed, can't decode: ${e.message}`);
		}
	}

	private _getCompleteName(workspacePath: string) {
		return `${this._postfix}_${encodeURIComponent(workspacePath)}`;
	}
}
