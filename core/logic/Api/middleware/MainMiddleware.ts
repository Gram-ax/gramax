import getAppVersion from "@core/utils/getAppVersion";
import { isAbortError } from "@core/utils/isAbortError";
import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import NetworkApiError from "@ext/errorHandlers/network/NetworkApiError";
import t from "@ext/localization/locale/translate";
import type ApiRequest from "../ApiRequest";
import type ApiResponse from "../ApiResponse";
import { apiUtils } from "../apiUtils";
import Middleware from "./Middleware";

// Tauri `invoke` and third-party code may reject with a string or a plain `{ name, message }` object.
const toError = (thrown: unknown): Error => {
	if (thrown instanceof Error) return thrown;
	if (typeof thrown === "string") return new Error(thrown);
	const { name, message } = (thrown ?? {}) as { name?: unknown; message?: unknown };
	const error = new Error(typeof message === "string" ? message : (JSON.stringify(thrown) ?? String(thrown)));
	if (typeof name === "string") error.name = name;
	return error;
};

export class MainMiddleware extends Middleware {
	private _ignoreErrorInstances = [DefaultError, NetworkApiError];

	constructor(private _path?: string) {
		super();
	}

	async Process(req: ApiRequest, res: ApiResponse): Promise<void> {
		// await applyCors(req, res);
		const appVersion = getAppVersion(this._app.conf?.version, this._app.conf?.isRelease);
		res.statusCode = 200;
		try {
			await this._next.Process(req, res);
		} catch (e) {
			if (isAbortError(e) && req.clientAbortSignal?.aborted) return apiUtils.sendAborted(res);

			let defaultError: DefaultError;
			if (this._ignoreErrorInstances.some((instance) => e instanceof instance)) {
				defaultError = e;
			} else {
				const error = this._getPathError(e);
				this._app.logger.logError(error, true);
				defaultError = new DefaultError(
					t("app.error.command-failed.body"),
					error,
					{ html: true, showCause: true, version: appVersion },
					false,
					t("app.error.command-failed.title"),
				);
			}
			if (this._app.conf.hideErrorCause) defaultError.setShowCause(false);
			if (defaultError.props?.logCause && defaultError.cause) {
				console.error({ version: appVersion, cause: defaultError.cause });
			}
			if (defaultError?.cause?.stack && defaultError.props?.version) {
				defaultError.cause.stack = this._addVersionToStack(
					defaultError.props.version,
					defaultError.cause.stack,
				);
			}
			apiUtils.sendError(res, defaultError);
		}
	}

	private _getPathError(thrown: unknown): Error {
		const e = toError(thrown);
		if (!this._path) return e;
		const command = this._path;
		const error = new Error(`${command} ${e.message}`);
		// WebKit stacks carry only frames, without the `Name: message` header V8 puts first.
		if (e.stack?.startsWith(`${e.name}:`)) error.stack = e.stack.replace(`${e.name}:`, `${e.name}: ${command}`);
		else error.stack = `Command: ${command}\nError: ${e.name}\nMessage: ${e.message}\n\n${e.stack ?? ""}`;
		return error;
	}

	private _addVersionToStack = (version: string, stack?: string): string => {
		const versionLine = `Version: ${version}`;
		if (!stack) return versionLine;
		if (stack.includes(versionLine)) return stack;
		return `${versionLine}\n${stack}`;
	};
}
