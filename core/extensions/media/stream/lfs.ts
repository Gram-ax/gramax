import { toBase64 } from "./base64";
import { readCapped } from "./body";

export type Fetch = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;

export interface LfsRemote {
	batchUrl: string;
	headers: Record<string, string>;
}

export interface LfsDownloadAction {
	href: string;
	header: Record<string, string>;
	expiresAt: number;
}

export type LfsBatchFailure =
	| { kind: "failed"; reason: "http"; status: number }
	| { kind: "failed"; reason: "object-error"; code?: number }
	| { kind: "failed"; reason: "network"; error: unknown }
	| { kind: "failed"; reason: "oid-mismatch" | "no-download-action" | "invalid-response" };

export type LfsBatchResult = { kind: "found"; action: LfsDownloadAction } | LfsBatchFailure;

type BatchAction = { href?: unknown; header?: Record<string, string>; expires_in?: unknown; expires_at?: unknown };
type BatchObject = { oid?: unknown; error?: { code?: unknown }; actions?: { download?: BatchAction } };

const LFS_CONTENT_TYPE = "application/vnd.git-lfs+json";
const MAX_BATCH_RESPONSE_BYTES = 64 * 1024;
// GitLab gives a download action no expiry; a fresh batch costs one request, a dead href costs a failed read.
const MAX_ACTION_TTL_MS = 10 * 60 * 1000;
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);
const MAX_REDIRECTS = 5;
// GitHub answers an LFS batch from a `git/*` agent with 403; the app's own LFS client goes as `gx-lfs` (`lfs.rs`).
const MEDIA_USER_AGENT = "gx-lfs/0.0.0";

const REPOSITORY_PATH = /^[\w.-]+(\/[\w.-]+)+$/;

// A dot-only segment is refused: a URL would normalize it into another repository.
export const isRepositoryPath = (value: unknown): value is string =>
	typeof value === "string" &&
	REPOSITORY_PATH.test(value) &&
	!value.split("/").some((segment) => /^\.+$/.test(segment));

export const lfsBatchUrl = (repositoryUrl: string): string =>
	`${repositoryUrl.replace(/\/+$/, "").replace(/\.git$/, "")}.git/info/lfs/objects/batch`;

export const basicAuthorization = (username: string, password: string): string =>
	`Basic ${toBase64(new TextEncoder().encode(`${username}:${password}`))}`;

const actionExpiresAt = (action: BatchAction, now: number): number => {
	const candidates = [now + MAX_ACTION_TTL_MS];
	if (typeof action.expires_in === "number" && action.expires_in > 0) candidates.push(now + action.expires_in * 1000);
	const expiresAt = typeof action.expires_at === "string" ? Date.parse(action.expires_at) : Number.NaN;
	if (Number.isFinite(expiresAt)) candidates.push(expiresAt);
	return Math.min(...candidates);
};

// Where callers name the LFS host, its batch could have the request carry any header anywhere: only credentials go.
const actionHeader = (header: Record<string, string> | undefined, trusted: boolean): Record<string, string> =>
	trusted
		? { ...header }
		: Object.fromEntries(Object.entries(header ?? {}).filter(([name]) => /^authorization$/i.test(name)));

export const requestLfsDownload = async (
	remote: LfsRemote,
	object: { oid: string; size: number },
	options: { fetch: Fetch; now: number; signal?: AbortSignal; trustsHost: boolean },
): Promise<LfsBatchResult> => {
	let response: Response;
	try {
		response = await options.fetch(remote.batchUrl, {
			method: "POST",
			redirect: "error",
			signal: options.signal,
			headers: {
				...remote.headers,
				Accept: LFS_CONTENT_TYPE,
				"Content-Type": LFS_CONTENT_TYPE,
				"User-Agent": MEDIA_USER_AGENT,
			},
			body: JSON.stringify({
				operation: "download",
				transfers: ["basic"],
				hash_algo: "sha256",
				objects: [{ oid: object.oid, size: object.size }],
			}),
		});
	} catch (error) {
		return { kind: "failed", reason: "network", error };
	}

	if (!response.ok) {
		await response.body?.cancel();
		return { kind: "failed", reason: "http", status: response.status };
	}

	let batch: { objects?: unknown };
	try {
		const text = await readCapped(response, MAX_BATCH_RESPONSE_BYTES);
		if (text === null) return { kind: "failed", reason: "invalid-response" };
		batch = JSON.parse(text);
	} catch {
		return { kind: "failed", reason: "invalid-response" };
	}

	const found = Array.isArray(batch?.objects) ? (batch.objects[0] as BatchObject) : undefined;
	if (!found || typeof found !== "object") return { kind: "failed", reason: "invalid-response" };
	if (found.oid !== object.oid) return { kind: "failed", reason: "oid-mismatch" };
	if (found.error) {
		const code = typeof found.error.code === "number" ? found.error.code : undefined;
		return { kind: "failed", reason: "object-error", code };
	}

	const download = found.actions?.download;
	if (!download || typeof download.href !== "string") return { kind: "failed", reason: "no-download-action" };
	return {
		kind: "found",
		action: {
			href: download.href,
			header: actionHeader(download.header, options.trustsHost),
			expiresAt: actionExpiresAt(download, options.now),
		},
	};
};

// Followed by hand: the `Authorization` of an LFS action must not reach the storage GitLab redirects `href` to.
export const fetchFollowingRedirects = async (
	href: string,
	headers: Record<string, string>,
	signal: AbortSignal,
	fetchImpl: Fetch,
): Promise<Response> => {
	let url = new URL(href);
	const requestHeaders = new Headers(headers);

	for (let redirects = 0; ; redirects++) {
		// Bun's `fetch` reads a `file:` URL from the local disk, and the first URL is the git host's word too.
		if (url.protocol !== "https:" && url.protocol !== "http:") throw new Error(`request to ${url.protocol}`);
		const response = await fetchImpl(url, { method: "GET", headers: requestHeaders, redirect: "manual", signal });
		if (!REDIRECT_STATUSES.has(response.status)) return response;

		await response.body?.cancel();
		const location = response.headers.get("location");
		if (!location) throw new Error(`redirect ${response.status} without Location`);
		if (redirects >= MAX_REDIRECTS) throw new Error("too many redirects");

		const next = new URL(location, url);
		if (url.protocol === "https:" && next.protocol === "http:") throw new Error("redirect from https to http");
		if (next.origin !== url.origin) requestHeaders.delete("authorization");
		url = next;
	}
};

export const downloadHeaders = (action: LfsDownloadAction, range: string | null): Record<string, string> => {
	const headers: Record<string, string> = {
		...action.header,
		"Accept-Encoding": "identity",
		"User-Agent": MEDIA_USER_AGENT,
	};
	if (range) headers.Range = range;
	return headers;
};
