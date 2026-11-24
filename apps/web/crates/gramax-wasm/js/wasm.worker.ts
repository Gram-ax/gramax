import { callRust } from "@app/resolveModule/rustcall/wasm.worker";
import type { RemoteProgress } from "@ext/git/core/GitCommands/model/GitCommandsModel";
import type { Span } from "@ext/loggers/opentelemetry/span";
import WasmModule from "../dist/gramax-wasm";
import { type BootEvent, moduleBody, toBootErrorInfo } from "./boot";
import { ptr2bytes, ptr2str, str2ptr } from "./utils";

const RAW_BYTES_COMMANDS = ["read_file", "git_read_file"];
const decoder = new TextDecoder();
const CORS_PROXY_KEY = 1;

const self = global.self as typeof global.self & {
	on_done: (callbackId: number, ptr: number) => void;
	send_otel: (spans: Span[]) => void;
	onRemoteProgress: (data: RemoteProgress) => void;
	wasm: unknown;
	store: (key: number, value: string) => Promise<void>;
	getStore: (key: number) => string;
};

export type WasmCallback = { command: string; callbackId: number };

const callbacks: { [id: number]: WasmCallback } = {};

const OUTPUT_LINES = 20;
const PROGRESS_INTERVAL_MS = 250;
const WASM_URL = new URL("../dist/gramax-wasm.wasm", import.meta.url).href;

const output: string[] = [];
const keepOutput = (line: string) => {
	output.push(line);
	if (output.length > OUTPUT_LINES) output.shift();
};

const postBoot = (event: BootEvent) => self.postMessage({ type: "boot", ...event });

const fail = (error: unknown) => postBoot({ event: "failed", error: toBootErrorInfo(error), output });

const countDownload = (body: ReadableStream<Uint8Array>) => {
	let loaded = 0;
	let postedAt = 0;
	return body.pipeThrough(
		new TransformStream<Uint8Array, Uint8Array>({
			transform(chunk, controller) {
				loaded += chunk.byteLength;
				const now = Date.now();
				if (now - postedAt >= PROGRESS_INTERVAL_MS) {
					postedAt = now;
					postBoot({ event: "download-progress", loaded });
				}
				controller.enqueue(chunk);
			},
			flush() {
				postBoot({ event: "download-progress", loaded });
				postBoot({ event: "downloaded" });
			},
		}),
	);
};

// Emscripten would fetch the module itself and say nothing until it is running; fetching it here keeps
// streaming compilation and shows how far the download got.
const instantiateWithProgress = async (imports: WebAssembly.Imports) => {
	const response = await fetch(WASM_URL, { credentials: "same-origin" });
	const counted = new Response(countDownload(moduleBody(response)), {
		headers: { "Content-Type": "application/wasm" },
	});
	return WebAssembly.instantiateStreaming(counted, imports);
};

const openStoredFile = async (location: string[]): Promise<File> => {
	const folders = location.slice(0, -1);
	let folder = await navigator.storage.getDirectory();
	for (const name of folders) folder = await folder.getDirectoryHandle(name);
	return (await folder.getFileHandle(location.at(-1))).getFile();
};

// OPFS refuses `getFile` while the wasm file system holds the file's exclusive access handle.
const LOCKED_ERRORS = ["NoModificationAllowedError", "InvalidStateError"];

// A posted `File` refers to the same OPFS data: the page's player reads it by ranges, no byte is copied.
const postStoredFile = (callbackId: number, location: string[]) =>
	openStoredFile(location).then(
		(file) => self.postMessage({ type: "call", callbackId, ok: true, res: file }),
		(error: unknown) => {
			const name = error instanceof DOMException && LOCKED_ERRORS.includes(error.name) ? "Locked" : "Other";
			self.postMessage({ type: "call", callbackId, ok: false, res: { name, message: String(error) } });
		},
	);

const loadModule = () =>
	WasmModule({
		print: keepOutput,
		printErr: keepOutput,
		instantiateWasm: (
			imports: WebAssembly.Imports,
			receive: (instance: WebAssembly.Instance, module: WebAssembly.Module) => void,
		) => {
			instantiateWithProgress(imports).then(({ instance, module }) => {
				postBoot({ event: "instantiated" });
				receive(instance, module);
			}, fail);
			return {};
		},
	});

const init = async () => {
	try {
		self.wasm = await loadModule();
	} catch (error) {
		fail(error);
		return;
	}

	self.store = async (key: number, value: string): Promise<void> => {
		const [len, ptr] = await str2ptr(value);
		self.wasm._store(key, len, ptr);
	};

	self.getStore = (key: number): string => {
		const ptr = self.wasm._get_store(key);
		const str = ptr2str(ptr);
		return str?.buf;
	};

	self.send_otel = (spans: Span[]) => {
		self.postMessage({ type: "otel", spans });
	};

	self.on_done = (innerCallbackId: number, ptr: number) => {
		const { command, callbackId } = callbacks[innerCallbackId] || {};
		delete callbacks[innerCallbackId];

		if (!command) return;

		const type = "call";

		if (RAW_BYTES_COMMANDS.includes(command)) {
			const bytes = ptr2bytes(ptr);
			self.postMessage({ type, callbackId, ok: bytes.ok, res: bytes.ok ? bytes.buf : decoder.decode(bytes.buf) });
			return;
		}

		const str_res = ptr2str(ptr);
		if (!str_res) {
			self.postMessage({ type, callbackId, ok: false, res: undefined });
			return;
		}

		if (command === "stored_file" && str_res.ok) {
			void postStoredFile(callbackId, JSON.parse(str_res.buf));
			return;
		}

		return self.postMessage({
			type,
			callbackId,
			ok: str_res.ok,
			res: str_res.buf ? JSON.parse(str_res.buf) : undefined,
		});
	};

	self.onRemoteProgress = (data) => {
		self.postMessage({ type: "remote-progress", data });
	};

	const broadcast = new BroadcastChannel("pthreads-broadcast");

	// eslint-disable-next-line @typescript-eslint/no-misused-promises
	self.addEventListener("message", async (ev) => {
		if (ev.data.type === "call") {
			let id: number;
			try {
				id = await callRust(ev.data.namespace, ev.data.command, ev.data.args);
			} catch (error) {
				const message = error instanceof Error ? error.message : String(error);
				self.postMessage({
					type: "call",
					callbackId: ev.data.callbackId,
					ok: false,
					res: { name: "Other", message },
				});
				return;
			}
			callbacks[id] = { callbackId: ev.data.callbackId, command: ev.data.command };

			if (ev.data.namespace === "git" && ev.data.command === "cancel")
				broadcast.postMessage({ type: "cancel", id: ev.data.args.id, date: Date.now() });
			return;
		}

		if (ev.data.type === "set-proxy") {
			await self.store(CORS_PROXY_KEY, ev.data.corsProxy);
			return;
		}

		if (ev.data.type === "set-otel-level") {
			(self.wasm as Record<string, (rank: number) => void>)._otel_set_level(ev.data.rank);
			return;
		}
	});

	self.postMessage({ type: "ready" });
};

void init();
