import { getExecutingEnvironment } from "@app/resolveModule/env";
import resolveModule from "@app/resolveModule/frontend";
import Path from "@core/FileProvider/Path/Path";
import safeDecode from "@core/utils/safeDecode";
import assert from "assert";
import { agentConfig } from "../../core/agentConfig";
import { MCP_PROMPT_MAP } from "../../prompts/mcpPromptMap";

export type HttpMethod = (typeof HttpRequest.METHODS)[number];

export type HttpMultipartField =
	| { name: string; value: string }
	| { name: string; filename: string; mime: string; data: Uint8Array };

export type HttpRequestBody = { type: "text"; data: string } | { type: "multipart"; fields: HttpMultipartField[] };

export type HttpRequestOptions = {
	url: string;
	method?: string;
	headers?: Record<string, string>;
	body?: HttpRequestBody;
	timeoutMs?: number;
};

export type HttpRequestResult = {
	status: number;
	statusText: string;
	ok: boolean;
	body: string;
	filename: string;
	contentType?: string;
	attachment?: boolean;
	bytes?: Uint8Array;
};

export class HttpRequest {
	private constructor() {}

	static readonly METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE", "REPORT", "PROPFIND"] as const;

	private static readonly _NETWORK_FAILURE = /failed to fetch|networkerror|load failed/i;

	static describeFailure(e: unknown): string {
		const msg = e instanceof Error ? e.message : String(e);
		if (getExecutingEnvironment() === "web" && e instanceof TypeError && HttpRequest._NETWORK_FAILURE.test(msg)) {
			return `HTTP request failed: ${msg}. ${MCP_PROMPT_MAP.httpRequest.browserBlocked}`;
		}
		return `HTTP request failed: ${msg}`;
	}

	static normalizeMethod(method?: string): HttpMethod {
		const nextMethod = (method ?? "GET").toUpperCase();
		assert(HttpRequest.METHODS.includes(nextMethod as HttpMethod), `Unsupported method: ${method ?? nextMethod}`);
		return nextMethod as HttpMethod;
	}

	static normalizeUrl(url: string): string {
		const parsed = new URL(url);
		assert(parsed.protocol === "http:" || parsed.protocol === "https:", `Unsupported protocol: ${parsed.protocol}`);
		return parsed.toString();
	}

	static isTextContentType(contentType?: string | null): boolean {
		if (!contentType) return true;
		const mime = contentType.split(";")[0].trim().toLowerCase();
		if (mime.startsWith("text/") || mime.endsWith("+json") || mime.endsWith("+xml")) return true;
		return (
			mime === "application/json" ||
			mime === "application/xml" ||
			mime === "application/javascript" ||
			mime === "application/ecmascript" ||
			mime === "application/yaml" ||
			mime === "application/x-yaml" ||
			mime === "application/x-ndjson" ||
			mime === "application/x-www-form-urlencoded"
		);
	}

	static async request(options: HttpRequestOptions): Promise<HttpRequestResult> {
		const method = HttpRequest.normalizeMethod(options.method);
		const url = HttpRequest.normalizeUrl(options.url);
		const headers = { ...(options.headers ?? {}) };
		const timeoutMs = options.timeoutMs ?? agentConfig.httpRequestTimeoutMs;

		let body: BodyInit | undefined;
		if (options.body?.type === "multipart") {
			for (const key of Object.keys(headers)) {
				if (key.toLowerCase() === "content-type") delete headers[key];
			}
			body = HttpRequest._formData(options.body.fields);
		} else if (method !== "GET" && options.body?.type === "text") {
			body = options.body.data;
		}

		if (getExecutingEnvironment() === "tauri" && options.body?.type !== "multipart") {
			const response = await resolveModule("httpFetch")(
				url,
				{ method, headers, body },
				{ timeout: { type: "on", ms: timeoutMs } },
			);
			if (response) return HttpRequest.fromResponse(url, response);
		}

		return HttpRequest._fetch(url, method, headers, body, timeoutMs);
	}

	private static _formData(fields: HttpMultipartField[]): FormData {
		const formData = new FormData();
		for (const field of fields) {
			if ("value" in field) {
				formData.append(field.name, field.value);
				continue;
			}
			const bytes = new Uint8Array(field.data.byteLength);
			bytes.set(field.data);
			formData.append(field.name, new Blob([bytes], { type: field.mime }), field.filename);
		}
		return formData;
	}

	private static async _fetch(
		url: string,
		method: string,
		headers: Record<string, string>,
		body?: BodyInit,
		timeoutMs?: number,
	): Promise<HttpRequestResult> {
		const signal =
			timeoutMs != null && typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function"
				? AbortSignal.timeout(timeoutMs)
				: undefined;
		return HttpRequest.fromResponse(url, await fetch(url, { method, headers, body, signal }));
	}

	static async fromResponse(url: string, response: Response): Promise<HttpRequestResult> {
		const contentType = response.headers.get("content-type") ?? undefined;
		const contentDisposition = response.headers.get("content-disposition") ?? undefined;
		HttpRequest._assertDownloadSize(url, Number(response.headers.get("content-length")) || 0);
		const base = {
			status: response.status,
			statusText: response.statusText ?? "",
			ok: response.status >= 200 && response.status < 300,
			filename: HttpRequest._filename(response.url || url, contentDisposition),
			contentType,
			attachment: /^attachment\b/i.test(contentDisposition ?? ""),
		};
		const bytes = await HttpRequest._readBody(url, response);
		if (HttpRequest.isTextContentType(contentType)) {
			return { ...base, body: new TextDecoder().decode(bytes), bytes };
		}
		return bytes.byteLength ? { ...base, body: "", bytes } : { ...base, body: "" };
	}

	private static async _readBody(url: string, response: Response): Promise<Uint8Array> {
		if (!response.body) return new Uint8Array();
		const reader = response.body.getReader();
		const chunks: Uint8Array[] = [];
		let size = 0;
		for (let read = await reader.read(); !read.done; read = await reader.read()) {
			size += read.value.byteLength;
			if (size > agentConfig.maxDownloadBytes) await reader.cancel();
			HttpRequest._assertDownloadSize(url, size);
			chunks.push(read.value);
		}
		const bytes = new Uint8Array(size);
		let offset = 0;
		for (const chunk of chunks) {
			bytes.set(chunk, offset);
			offset += chunk.byteLength;
		}
		return bytes;
	}

	private static _assertDownloadSize(url: string, size: number): void {
		assert(size <= agentConfig.maxDownloadBytes, `Response exceeds ${agentConfig.maxDownloadMb} MB: ${url}`);
	}

	private static _filename(url: string, contentDisposition?: string): string {
		const fromHeader = /filename\*?=(?:UTF-8''|"?)([^";]+)/i.exec(contentDisposition ?? "")?.[1];
		const fromUrl = new Path(new URL(url).pathname).nameWithExtension ?? "";
		const name = safeDecode(fromHeader?.trim() || fromUrl).replace(/[/\\\p{Cc}]/gu, "_");
		return new Path(name).extension ? name : "download.bin";
	}
}
