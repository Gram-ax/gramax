/** biome-ignore-all lint/suspicious/noExplicitAny: args/error shapes vary across fs and git backends */
import IoError from "@core/FileProvider/DiskFileProvider/DFPIOError";
import { healthcheckEvents } from "@ext/git/core/GitCommands/errors/HealthcheckEvents";
import { LibGit2Error } from "@ext/git/core/GitCommands/errors/LibGit2Error";
import GitErrorCode from "@ext/git/core/GitCommands/errors/model/GitErrorCode";
import { span } from "@ext/loggers/opentelemetry";
import { fsArgOrder } from "./fsArgOrder";
import type { RustCallFn, RustCallOptions } from "./index";
import { parseCommand } from "./parseCommand";
import { printableArgs } from "./printableArgs";
import redactCreds from "./redactCreds";

/**
 * The napi binding of `apps/docportal/crates/gramax-core-native`: one exported function per fs/git command,
 * plus a few non-callable exports (enums), hence `unknown` — every call site checks for a function.
 */
export type NativeModule = Record<string, unknown>;

const tryParse = (data: any) => {
	try {
		return JSON.parse(data);
	} catch {
		return data;
	}
};

// Under Bun a napi error has no stack, so the message is the only thing to go by
const parseNativeError = (err: any) => {
	if (typeof err === "string") return tryParse(err);
	return typeof err?.message === "string" ? tryParse(err.message) : err;
};

const intoTreeReadScope = (data: any) => {
	if (!data || data === "HEAD") return { objectType: "Head", reference: null };
	if (data.commit) return { objectType: "Commit", reference: data.commit };
	if (data.reference) return { objectType: "Reference", reference: data.reference };
};

/**
 * Builds the `rustCall` dispatcher over a loaded napi module. Shared by every Node environment that
 * has the module: `docportal` loads it through `rustcall/docportal.ts` (jest through `rustcall/native.ts`), `cli` receives it from its entry point at startup.
 */
export const createNativeCall = (native: NativeModule): RustCallFn => {
	const callFs = async <O>(cmd: string, args: Record<string, unknown>): Promise<O> => {
		const order = fsArgOrder[cmd];
		if (!order) throw new Error(`unknown fs command: ${cmd}`);

		const fn = native[cmd];
		if (typeof fn !== "function") throw new Error(`native fs binding missing: ${cmd}`);

		const ctx = span()?.spanContext();
		const spanId = ctx?.spanId;
		const traceId = ctx?.traceId;

		const positional = order.map((key) => {
			const v = args[key];
			if (key === "scope") {
				const s = v as { kind?: string; scope?: unknown };
				if (s && s.kind === "git" && s.scope === "HEAD") {
					return JSON.stringify({ ...s, scope: null });
				}
				return JSON.stringify(v);
			}
			if (key === "compress") return v ? JSON.stringify(v) : null;
			if (key === "opts") return JSON.stringify(v ?? {});
			if (key === "content") {
				if (Buffer.isBuffer(v)) return v;
				if (typeof v === "string") return Buffer.from(v);
				if (v instanceof Uint8Array) return Buffer.from(v);
				return Buffer.from((v ?? "") as string);
			}
			return v;
		});

		try {
			const isReadFile = cmd === "read_file";
			const result = await fn(...positional, spanId, traceId);
			if (isReadFile) return result as O;
			if (typeof result === "string") return JSON.parse(result) as O;
			return result as O;
		} catch (err: unknown) {
			const error = parseNativeError(err);
			if (error?.name === "Git") {
				const subset = typeof error.subset === "number" ? error.subset : 0;
				const klass = typeof error.class === "number" ? error.class : 0;
				const code = typeof error.code === "number" ? error.code : 0;
				const message = error.message ?? "";
				throw new LibGit2Error(`git (${cmd}, ${subset}, ${klass}, ${code})`, message, subset, klass, code, cmd);
			}
			// fs commands serialize as `{name, message}`, core commands (scan_workspace, scan_catalog)
			// as `{kind, message}`. Read both, or a refusal from a scan loses its discriminant.
			const code = error?.name ?? error?.kind;
			throw new IoError({
				name: `IO (${cmd})`,
				code,
				message: `${code ?? "Error"}: ${error?.message ?? error};\nargs: ${printableArgs(args)}`,
			});
		}
	};

	const callGit = async <O>(cmd: string, args: any = {}, opts?: RustCallOptions): Promise<O> => {
		let stringifiedArgs: string | null = null;

		if (cmd === "clone") args.callback = (_: unknown, val: string) => opts?.onProgress?.(JSON.parse(val));
		if (cmd === "diff") stringifiedArgs = JSON.stringify(args);

		if (typeof args.scope !== "undefined") args.scope = intoTreeReadScope(args.scope);

		const ctx = span()?.spanContext();
		const spanId = ctx?.spanId;
		const traceId = ctx?.traceId;

		const fn = native[cmd];
		if (typeof fn !== "function") throw new Error(`native git binding missing: ${cmd}`);

		try {
			const promise = stringifiedArgs
				? fn(stringifiedArgs, spanId, traceId)
				: fn(...Object.values(args), spanId, traceId);
			const result = await promise;
			// Bun can resolve a native promise with an Error that has no stack.
			if (result instanceof Error || result?.stack) throw result;
			return typeof result === "string" ? JSON.parse(result) : result;
		} catch (err: any) {
			const error = parseNativeError(err);
			redactCreds(args);

			const libGit2Error = new LibGit2Error(
				`git (${cmd}, ${error.subset ?? "<unknown subset>"}, ${error.class ?? "<unknown class>"}, ${
					error.code ?? "<unknown code>"
				})`,
				`${error?.message?.trim() || error}`,
				error.subset,
				error.class,
				error.code,
				cmd,
				args,
			);

			if (libGit2Error.code === GitErrorCode.HealthcheckFailed && args?.repoPath) {
				await healthcheckEvents.emit("healthcheck-failed", { repoPath: args.repoPath, error: libGit2Error });
			}

			throw libGit2Error;
		}
	};

	return async <O>(command: string, args: any = {}, opts?: RustCallOptions): Promise<O> => {
		const [namespace, cmd] = parseCommand(command);
		return namespace === "git" ? callGit<O>(cmd, args, opts) : callFs<O>(cmd, args);
	};
};
