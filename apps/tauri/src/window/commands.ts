import { DESKTOP_CALLBACK_URL } from "@core/Api/desktopCallbackUrl";
import { span } from "@ext/loggers/opentelemetry";
import type { PdfDestination } from "@ext/print/types";
import type { UpdateCheckSchedule } from "@ext/settings/logic/updateCheckPolicy";
import { getVersion } from "@tauri-apps/api/app";
import { type InvokeArgs, type InvokeOptions, invoke as rawInvoke } from "@tauri-apps/api/core";
import { listen, once } from "@tauri-apps/api/event";
import { getAllWebviews } from "@tauri-apps/api/webview";
import { confirm } from "@tauri-apps/plugin-dialog";
import { fetch as tauriFetch } from "@tauri-apps/plugin-http";
import type { UpdateError } from "../update/useUpdateChecker";

export type HttpListenOnceAction = { type: "redirect"; value: string } | { type: "tryClose" };

export interface HttpListenOnceOptions {
	url: string;
	action: HttpListenOnceAction;
	callbackName: string;
}

export const invoke = <T>(cmd: string, args?: InvokeArgs, options?: InvokeOptions): Promise<T> => {
	const ctx = span()?.spanContext();

	return rawInvoke<T>(cmd, args, {
		...options,
		headers: {
			"span-id": ctx?.spanId,
			"trace-id": ctx?.traceId,
		},
	});
};

/** The machine's memory in bytes. */
export const totalMemory = () => invoke<number>("total_memory");

export const httpListenOnce = async ({ action, callbackName, url }: HttpListenOnceOptions) => {
	await invoke("http_listen_once", {
		url,
		action,
		callbackName,
	});
};

export const openChildWindow = async (opts: { url: string; redirect?: string }): Promise<Window> => {
	const dummy = { onLoadApp: undefined, focus: () => {} };
	await once("on_done", (ev) => dummy.onLoadApp({ search: `?${ev.payload as string}` }));

	if (opts.redirect) {
		void httpListenOnce({
			url: opts.url.replace(/redirect=.*$/, `redirect=${encodeURIComponent(DESKTOP_CALLBACK_URL)}`),
			action: { type: "redirect", value: opts.redirect },
			callbackName: "on_done",
		});
	} else {
		window.location.replace(opts.url);
	}

	return dummy as unknown as Window;
};

export const openDirectory = () => invoke<string>("open_directory");

export type HttpFetchOptions = {
	timeout?: { type: "off" } | { type: "on"; ms: number };
};

// WKWebView has AbortSignal.any only since Safari 17.4 (macOS 14.4)
const onAnyAbort = (signals: AbortSignal[], onAbort: (reason: unknown) => void): (() => void) => {
	const listeners = new AbortController();
	for (const signal of signals) {
		if (signal.aborted) {
			onAbort(signal.reason);
			break;
		}
		signal.addEventListener("abort", () => onAbort(signal.reason), { signal: listeners.signal });
	}
	return () => listeners.abort();
};

const keepPluginFields = (response: Response, source: Response): Response => {
	const clone = response.clone.bind(response);
	Object.defineProperties(response, {
		url: { value: source.url },
		headers: { value: source.headers },
		clone: { value: () => keepPluginFields(clone(), source) },
	});
	return response;
};

const abortableBody = (response: Response, signals: AbortSignal[]): Response => {
	if (!response.body || !signals.length) return response;

	const reader = response.body.getReader();
	let stopListening = () => {};
	const body = new ReadableStream<Uint8Array>({
		start: (controller) => {
			stopListening = onAnyAbort(signals, (reason) => {
				stopListening();
				controller.error(reason);
				reader.cancel(reason).catch(() => {});
			});
		},
		pull: async (controller) => {
			try {
				const chunk = await reader.read();
				if (!chunk.done) return controller.enqueue(chunk.value);
				stopListening();
				controller.close();
			} catch (error) {
				stopListening();
				controller.error(error);
			}
		},
		cancel: (reason) => {
			stopListening();
			return reader.cancel(reason);
		},
	});

	const abortable = new Response(body, { status: response.status, statusText: response.statusText });
	return keepPluginFields(abortable, response);
};

export const httpFetch = async (
	input: Parameters<typeof tauriFetch>[0],
	init?: Parameters<typeof tauriFetch>[1],
	options?: HttpFetchOptions,
): Promise<Response> => {
	const timeout = options?.timeout ?? { type: "on" as const, ms: 30_000 };
	const signals = [init?.signal, timeout.type === "on" ? AbortSignal.timeout(timeout.ms) : undefined].filter(
		(signal): signal is AbortSignal => !!signal,
	);

	// The plugin cancels by resource id, unawaited: the request id is gone once the headers arrive and the body id
	// once the body is read, so an abort reaching the plugin later is an unhandled "The resource id … is invalid".
	const request = new AbortController();
	const stopRequest = onAnyAbort(signals, (reason) => request.abort(reason));
	try {
		const response = await tauriFetch(input, {
			...init,
			connectTimeout: init?.connectTimeout ?? 10_000,
			signal: request.signal,
		});
		return abortableBody(response, signals);
	} finally {
		stopRequest();
	}
};

export const mailFetch = (req: {
	url: string;
	command?: string;
	body?: string;
	auth?: { username: string; password: string };
	attachment?: { uid: number; section: string; encoding: string };
}): Promise<{
	status: string;
	statusText: string;
	ok: boolean;
	body: string;
	truncated: boolean;
	attachmentBase64?: string;
}> => {
	return invoke("plugin:plugin-mail|mail_request", { req });
};

export const moveToTrash = (path: string) => invoke<void>("move_to_trash", { path });

export const openInDefaultApp = (path: string) => invoke<void>("open_in_default_app", { path });

export const showLogs = () => invoke<void>("show_logs");

export const choosePdfDestination = (fileName: string) =>
	invoke<PdfDestination>("choose_pdf_destination", { fileName });

export const savePdf = (path: string) => invoke<void>("save_pdf", { path });

export const showInFolder = (path: string) => invoke<void>("show_in_folder", { path });

export const openInWeb = (url: string) => invoke<void>("open_in_web", { url });

export const setSessionData = (key: string, data: string) => invoke<void>("set_session_data", { key, data });

export const openWindowWithUrl = (url: string) => invoke<void>("open_window_with_url", { url });

export const setBadge = (count: number | null) => invoke<void>("set_badge", { count });

export const historyBackForwardGo = (forward: boolean) => invoke<void>("history_back_forward_go", { forward });

export const historyBackForwardCanGo = () => invoke<[boolean, boolean]>("history_back_forward_can_go");

export type UpdateCheckResult = "up-to-date" | "update-found" | "in-progress";

/**
 * `update_check` downloads a found update before it returns. With `resolveOnFound` the promise settles
 * as soon as the update is found (download started or it was already cached); the download goes on in
 * the background and reports to the update toast through `update:*` events.
 */
export const updateCheck = async (
	clearCache: boolean,
	{ manual, resolveOnFound = false }: { manual: boolean; resolveOnFound?: boolean },
): Promise<UpdateCheckResult> => {
	if (clearCache) await invoke<void>("update_cache_clear");
	if (!resolveOnFound) return invoke<UpdateCheckResult>("update_check", { manual });

	let onFound!: () => void;
	const found = new Promise<UpdateCheckResult>((resolve) => {
		onFound = () => resolve("update-found");
	});
	// Subscribe before invoking, otherwise an early `update:incoming` could be missed.
	const unlisten = await Promise.all([listen("update:incoming", onFound), listen("update:ready", onFound)]);

	const check = invoke<UpdateCheckResult>("update_check", { manual });
	// A download failure after an early return reaches the user through the `update:error` toast.
	check.catch(() => {});

	try {
		return await Promise.race([check, found]);
	} finally {
		for (const stop of unlisten) stop();
	}
};

export const updateInstall = () => invoke<void>("update_install");

/** Version of the installed app bundle — the one the Rust updater compares against (`is_version_differs`). */
export const getAppVersion = () => getVersion();

export const updateIsReady = () => invoke<boolean>("update_is_ready");

/** The error of an install that started on exit and failed again at launch; handed out once. */
export const updateTakeStartupError = () => invoke<UpdateError | null>("update_take_startup_error");

export const updateCacheClear = () => invoke<void>("update_cache_clear");

export const updateInstallByPath = () => invoke<void>("update_install_by_path");

export const updateResetBytes = () => invoke<void>("update_reset_bytes");

export const updateScheduleSet = (schedule: UpdateCheckSchedule) => invoke<void>("update_schedule_set", { schedule });

const reloadAll = async () => {
	const webviews = await getAllWebviews();
	for (const webview of webviews) setTimeout(() => void webview.emit("reload"), 100);
};

export const restartApp = () => invoke<void>("restart_app");

(window.confirm as unknown) = async (message?: string) => {
	return await confirm(message);
};

Object.assign(window, {
	updateCheck,
	updateInstall,
	updateCacheClear,
	updateInstallByPath,
	updateResetBytes,
	setBadge,
	reloadAll,
	restartApp,
});
