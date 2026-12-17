/** biome-ignore-all lint/suspicious/noExplicitAny: cross-thread postMessage payloads */
import IoError from "@core/FileProvider/DiskFileProvider/DFPIOError";
import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import { healthcheckEvents } from "@ext/git/core/GitCommands/errors/HealthcheckEvents";
import { LibGit2Error } from "@ext/git/core/GitCommands/errors/LibGit2Error";
import GitErrorCode from "@ext/git/core/GitCommands/errors/model/GitErrorCode";
import t from "@ext/localization/locale/translate";
import { span } from "@ext/loggers/opentelemetry";
import { parseCommand, type RustCallOptions } from "./index";
import { printableArgs } from "./printableArgs";
import redactCreds from "./redactCreds";
import { withRepositoryTurn } from "./repositoryTurn";
import { withWebCatalogChanges } from "./WebCatalogChanges";

let callbackId = 0;
const callbacks: Record<number, { resolve: (data: any) => void; reject: (err: unknown) => void }> = {};

type ProgressHandler = RustCallOptions["onProgress"];

// The worker tags a progress event with the cancel token of the call it belongs to and nothing else.
const progressHandlers = new Map<number, ProgressHandler>();

const routeProgress = (args: any, onProgress: ProgressHandler | undefined): (() => void) => {
	const token: number | undefined = args.opts?.cancelToken ?? args.cancelToken;
	if (!token || !onProgress) return () => {};
	progressHandlers.set(token, onProgress);
	return () => progressHandlers.delete(token);
};

export const dispatchRemoteProgress = (progress: any) => {
	progressHandlers.get(progress?.data?.id)?.(progress);
};

class WasmResponseError extends Error {
	constructor(readonly response: any) {
		super("WASM call failed");
	}
}

export const callWasm = async <O>(command: string, args: any = {}, opts?: RustCallOptions): Promise<O> => {
	const [namespace, cmd] = parseCommand(command);

	let response: any;
	try {
		const holdsRepository = namespace === "git" && typeof args?.repoPath === "string";
		return await withWebCatalogChanges(namespace, cmd, args, async () => {
			const post = async () => {
				const promise = new Promise<any>((resolve, reject) => {
					callbacks[++callbackId] = { resolve, reject };
				});

				const ctx = span()?.spanContext();
				if (ctx) {
					args.spanId = ctx.spanId;
					args.traceId = ctx.traceId;
				}

				(window as any).wasm.postMessage({
					type: "call",
					namespace,
					command: cmd,
					args,
					callbackId,
				});

				const stopProgress = routeProgress(args, opts?.onProgress);
				const data = await promise.finally(stopProgress);
				if (!data.ok) throw new WasmResponseError(data.res);
				return data.res;
			};
			// Innermost: the turn is held only while the worker runs the call, which waits for nothing, so the catalog
			// journal's locks around it cannot deadlock with it.
			return holdsRepository ? withRepositoryTurn(args.repoPath, post) : post();
		});
	} catch (error) {
		if (!(error instanceof WasmResponseError)) throw error;
		response = error.response;
	}

	if (namespace === "git") {
		let message = typeof response === "string" ? response : response?.message;
		// libgit2 in wasm echoes the url with credentials into the message, so scrub it there too.
		if (args?.creds?.accessToken && typeof message === "string")
			message = message.replace(args.creds.accessToken, "<redacted>");
		redactCreds(args);
		const libGit2Error = new LibGit2Error(
			`git (${cmd}, ${response?.subset ?? "<unknown subset>"}, ${response?.class ?? "<unknown class>"}, ${
				response?.code ?? "<unknown code>"
			})`,
			`${message?.trim()}`,
			response?.subset,
			response?.class,
			response?.code,
			cmd,
			args,
		);
		if (libGit2Error.code === GitErrorCode.HealthcheckFailed && args?.repoPath) {
			await healthcheckEvents.emit("healthcheck-failed", { repoPath: args.repoPath, error: libGit2Error });
		}
		throw libGit2Error;
	}

	const err = typeof response === "string" ? JSON.parse(response) : response;
	const ioError = new IoError({
		name: `IO (${cmd})`,
		code: err?.name,
		message: `${err?.name}: ${err?.message};\nargs: ${printableArgs(args)}`,
	});
	if (ioError.code === "StorageFull") throw browserStorageFull(ioError);
	throw ioError;
};

const browserStorageFull = (cause: IoError) =>
	new DefaultError(
		t("app.error.browser-storage-full.desc"),
		cause,
		undefined,
		false,
		t("app.error.browser-storage-full.title"),
	);

export const onRustWasmCallback = (ev: MessageEvent) => {
	if (ev.data?.type !== "call" || !ev.data.callbackId) return;
	const promise = callbacks[ev.data.callbackId];
	delete callbacks[ev.data.callbackId];
	promise?.resolve(ev.data);
};
