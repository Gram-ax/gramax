/** biome-ignore-all lint/suspicious/noExplicitAny: tauri InvokeArgs / error shapes vary */
import { isTauriMobile } from "@app/resolveModule/env";
import type { FsScope } from "@core/FileProvider/DiskFileProvider/DFPIntermediateCommands";
import IoError from "@core/FileProvider/DiskFileProvider/DFPIOError";
import { healthcheckEvents } from "@ext/git/core/GitCommands/errors/HealthcheckEvents";
import { LibGit2Error } from "@ext/git/core/GitCommands/errors/LibGit2Error";
import GitErrorCode from "@ext/git/core/GitCommands/errors/model/GitErrorCode";
import { span } from "@ext/loggers/opentelemetry";
import { Channel, convertFileSrc, type InvokeArgs } from "@tauri-apps/api/core";
import { invoke } from "../../../apps/tauri/src/window/commands";
import { parseCommand, type RustCallOptions } from "./index";
import { printableArgs } from "./printableArgs";
import redactCreds from "./redactCreds";
import type { RunningOperation } from "./running";

/** `HubEvent` of `apps/tauri/plugins/plugin-gramax-core/src/progress.rs`. */
export type HubEvent = { event: "progress"; data: unknown } | { event: "end"; data: { error: unknown } };

const otelHeaders = (): Record<string, string> => {
	const ctx = span()?.spanContext();
	if (!ctx?.spanId || !ctx?.traceId) return {};
	return { "span-id": ctx.spanId, "trace-id": ctx.traceId };
};

const FS_CUSTOM_PROTOCOL_COMMANDS = isTauriMobile() ? ["read_file"] : ["read_file", "write_file"];

type FsArgs = InvokeArgs & { scope: FsScope; path: string };

const fsCustomProtocol = async <O>(cmd: string, args: FsArgs & { content?: Buffer; compress?: object }): Promise<O> => {
	const scope = args.scope;
	const relPath = args.path || ".";

	switch (cmd) {
		case "read_file": {
			const readRes = await fetch(convertFileSrc(relPath, "gx-fs"), {
				headers: { "x-fs-ctx": encodeURIComponent(JSON.stringify(scope)), ...otelHeaders() },
			});
			if (readRes.ok) return (await readRes.arrayBuffer()) as O;

			const readerr = await readRes.json();
			throw new IoError({
				name: "IO (gx-fs / read_file)",
				code: readerr.name,
				message: `${readerr.name}: ${readerr.message};\nargs: ${printableArgs(args)}`,
			});
		}

		case "write_file": {
			const url = convertFileSrc(relPath, "gx-fs");
			const headers: Record<string, string> = {
				"x-fs-ctx": encodeURIComponent(JSON.stringify(scope)),
				...otelHeaders(),
			};
			if (args.compress) headers["x-compress"] = JSON.stringify(args.compress);

			const writeRes = await fetch(url, { method: "POST", body: args.content, headers });
			if (writeRes.ok) return;
			const writeerr = await writeRes.json();
			throw new IoError({
				name: "IO (gx-fs / write_file)",
				code: writeerr.name,
				message: `${writeerr.name}: ${writeerr.message};\nargs: ${printableArgs(args)}`,
			});
		}
	}
};

const fsPluginInvoke = async <O>(cmd: string, args: FsArgs): Promise<O> => {
	try {
		return await invoke(`plugin:plugin-gramax-core|${cmd}`, args);
	} catch (err: any) {
		// fs commands serialize as `{name, message}`, core commands (scan_workspace, scan_catalog)
		// as `{kind, message}`. Read both, or a refusal from a scan loses its discriminant.
		const code = err?.name ?? err?.kind;
		throw new IoError({
			name: `IO (${cmd})`,
			code,
			message: `${code}: ${err?.message};\nargs: ${printableArgs(args)}`,
		});
	}
};

const callFs = async <O>(cmd: string, args: FsArgs, opts?: RustCallOptions): Promise<O> => {
	// WKWebView logs failed resource requests even when the caller handles the missing optional file.
	if (cmd === "read_file" && opts?.expectedNotFound)
		return fsPluginInvoke("read_file_range", { scope: args.scope, path: args.path, offset: 0, length: null });
	const scope = args?.scope;
	if (FS_CUSTOM_PROTOCOL_COMMANDS.includes(cmd) && scope) return fsCustomProtocol(cmd, args);
	return fsPluginInvoke(cmd, args);
};

const parseGitError = (err: any) => {
	try {
		return typeof err === "string"
			? JSON.parse(err)
			: { message: err.message, subset: err.subset, class: err.class, code: err.code };
	} catch {
		return { message: err, subset: -1, class: -1, code: -1 };
	}
};

const gitReadFileCustomProtocol = async <O>(args: any): Promise<O> => {
	const fsScope = encodeURIComponent(JSON.stringify({ kind: "git", repo: args.repoPath, scope: args.scope }));
	const url = convertFileSrc(args.path, "gx-fs");
	const readRes = await fetch(url, { method: "GET", headers: { "x-fs-ctx": fsScope, ...otelHeaders() } });
	if (readRes.ok) return (await readRes.arrayBuffer()) as O;

	const err = await readRes.json();
	redactCreds(args);
	const libGit2Error = new LibGit2Error(
		`git (git_read_file, ${err.subset ?? "<unknown subset>"}, ${err.class ?? "<unknown class>"}, ${
			err.code ?? "<unknown code>"
		})`,
		`${err.message?.trim() || err}`,
		err.subset,
		err.class,
		err.code,
		"git_read_file",
		args,
	);

	if (libGit2Error.code === GitErrorCode.HealthcheckFailed && args?.repoPath) {
		await healthcheckEvents.emit("healthcheck-failed", { repoPath: args.repoPath, error: libGit2Error });
	}

	throw libGit2Error;
};

const toGitError = async (cmd: string, args: any, err: any): Promise<LibGit2Error> => {
	redactCreds(args);
	const error = parseGitError(err);
	const libGit2Error = new LibGit2Error(
		`git (${cmd}, ${error.subset ?? "<unknown subset>"}, ${error.class ?? "<unknown class>"}, ${
			error.code ?? "<unknown code>"
		})`,
		`${error.message?.trim()}`,
		error.subset,
		error.class,
		error.code,
		cmd,
		args,
	);

	if (libGit2Error.code === GitErrorCode.HealthcheckFailed && args?.repoPath) {
		await healthcheckEvents.emit("healthcheck-failed", { repoPath: args.repoPath, error: libGit2Error });
	}

	return libGit2Error;
};

const progressChannel = (onProgress: RustCallOptions["onProgress"], onEnd?: (error: unknown) => void) =>
	new Channel<HubEvent>((message) => {
		if (message.event === "progress") onProgress?.(message.data);
		else onEnd?.(message.data.error);
	});

const callGit = async <O>(cmd: string, args: any = {}, opts?: RustCallOptions): Promise<O> => {
	if (args?.scope === "HEAD") args.scope = null;
	try {
		if (cmd === "git_read_file") return await gitReadFileCustomProtocol<O>(args);
		const invokeArgs = opts?.onProgress ? { ...args, onProgress: progressChannel(opts.onProgress) } : args;
		return await invoke<O>(`plugin:plugin-gramax-core|${cmd}`, invokeArgs);
	} catch (err: any) {
		throw await toGitError(cmd, args, err);
	}
};

export const call = async <O>(command: string, args: any = {}, opts?: RustCallOptions): Promise<O> => {
	const [namespace, cmd] = parseCommand(command);
	return namespace === "git" ? callGit<O>(cmd, args, opts) : callFs<O>(cmd, args, opts);
};

export const listRunning = () => invoke<RunningOperation[]>("plugin:plugin-gramax-core|running_operations");

export const attachRunning = async (operation: RunningOperation, opts: RustCallOptions): Promise<boolean> => {
	// The end may arrive before the command answers, so it is awaited from before the call.
	let end: (error: unknown) => void;
	const ended = new Promise<unknown>((resolve) => {
		end = resolve;
	});

	const attached = await invoke<boolean>("plugin:plugin-gramax-core|attach_operation", {
		id: operation.id,
		onProgress: progressChannel(opts.onProgress, end),
	});
	if (!attached) return false;

	const error = await ended;
	if (error) throw await toGitError(operation.kind, { repoPath: operation.repoPath }, error);
	return true;
};
