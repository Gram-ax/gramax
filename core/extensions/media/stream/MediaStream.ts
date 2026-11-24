import { deadline, guardIdle, onBodyEnd, readCapped } from "./body";
import type { MediaStreamConfig } from "./config";
import {
	downloadHeaders,
	type Fetch,
	fetchFollowingRedirects,
	type LfsBatchFailure,
	type LfsDownloadAction,
	type LfsRemote,
} from "./lfs";
import { clientAddress, StreamLimit } from "./limits";
import { type Detached, type MediaObjectStore, ObjectPreparations, type OpenObject, type Preparation } from "./objects";
import {
	type ByteSpan,
	contentRange,
	FROM_START,
	parseRangeHeader,
	type RequestedRange,
	resolveRange,
	unsatisfiedRange,
	windowOf,
} from "./range";
import {
	type ActionResult,
	DownloadActions,
	type HostMode,
	HostModes,
	objectKey,
	probeHostMode,
	RemoteVault,
} from "./remotes";
import { json, plain } from "./responses";
import {
	type IssuedTicket,
	isMediaMime,
	isMediaOid,
	isMediaSize,
	type MediaObject,
	type Ticket,
	TicketSigner,
} from "./ticket";
import { type MediaWindow, MediaWindows, type OpenWindow, type WindowHold, type WindowOpening } from "./windows";

export type TicketRequest = MediaObject & { fields: Record<string, unknown> };

export type MediaGrant =
	| { kind: "granted"; remote: LfsRemote; remoteKey?: string; viewer?: string }
	| { kind: "refused"; status: 400 | 401 | 403 | 503 };

export interface MediaStreamHost {
	authorize?(request: Request, ticketRequest: TicketRequest): Promise<MediaGrant>;
	resolveRemote?(remoteKey: string): Promise<LfsRemote | null>;
	/**
	 * `false` for a host whose callers name the LFS host themselves, as on the cloud git proxy: nothing learnt from
	 * one caller's host serves another — no disk cache, and a host's Range support is remembered per remote, not per origin.
	 */
	sharedState?: boolean;
	/** `false` for a host whose players cannot read a video whole when its stream fails, as a portal's. */
	wholeReadFallback?: boolean;
}

export type IssueResult =
	| ({ kind: "issued"; hostMode?: HostMode } & IssuedTicket)
	| { kind: "refused"; status: 404 | 501 | 502 };

const FAILURES = ["upstream-failed", "cache-failed", "failed", "refused"] as const;

export type MediaEvent = (typeof FAILURES)[number] | "served" | "ticket-issued" | "mode-changed";

export const isMediaFailure = (event: MediaEvent): boolean => (FAILURES as readonly MediaEvent[]).includes(event);

export type MediaLog = (event: MediaEvent, attrs: Record<string, string | number | undefined>) => void;

export interface MediaStreamDeps {
	host: MediaStreamHost;
	config: MediaStreamConfig;
	store?: MediaObjectStore;
	fetch?: Fetch;
	now?: () => number;
	log?: MediaLog;
	detached?: Detached;
}

type Target = { remoteKey: string; remote: LfsRemote };

type Refusal =
	| { kind: "stale" }
	| { kind: "no-range" }
	| { kind: "unsatisfiable" }
	| { kind: "size-mismatch" }
	| { kind: "window-moved" }
	| { kind: "status"; status: number }
	| { kind: "network"; error: unknown };

type HeldWindow = { window: MediaWindow<Refusal> } & WindowHold;

export const MEDIA_ROUTE = "/-/media";

const TICKET_PATH = /^v\/([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)(\/status)?$/;
const MAX_TICKET_REQUEST_BYTES = 4096;
const STALE_HREF_STATUSES = new Set([401, 403, 404, 410]);
const CONTENT_RANGE = /^bytes (\d+)-(\d+)\/(\d+|\*)$/;
const RETRY_AFTER_SECONDS = "2";
const UPSTREAM_HEADERS_TIMEOUT_MS = 30_000;
const UPSTREAM_IDLE_TIMEOUT_MS = 60_000;
// Bun.serve closes a connection silent for its `idleTimeout`, 10 s by default: a host on it must wait out a batch,
// the answer's headers and a stalled body.
export const MEDIA_IDLE_SECONDS = (2 * UPSTREAM_HEADERS_TIMEOUT_MS + UPSTREAM_IDLE_TIMEOUT_MS) / 1000;
const PREPARATION_ERROR_TTL_MS = 30_000;
// A vault handle never looks like a repository path, so the host's own keys cannot collide with it.
const VAULT_KEY_PREFIX = "~";

// A ticket is a key to the video while it lives: a log names the route, never the path with the ticket.
const loggedRoute = (path: string) => {
	if (!path.startsWith("v/")) return path;
	return path.endsWith("/status") ? "status" : "stream";
};

const isMissingObject = (failure: LfsBatchFailure) =>
	failure.reason === "object-error" || failure.reason === "oid-mismatch" || failure.reason === "no-download-action";

const isDenied = (failure: LfsBatchFailure) =>
	failure.reason === "http" && (failure.status === 401 || failure.status === 403 || failure.status === 404);

export class MediaStream {
	private readonly _fetch: Fetch;
	private readonly _now: () => number;
	private readonly _log: MediaLog;
	private readonly _vault = new RemoteVault();
	private readonly _actions: DownloadActions;
	private readonly _modes: HostModes;
	private readonly _sharedState: boolean;
	private readonly _store: MediaObjectStore | undefined;
	private readonly _windows: MediaWindows<Refusal>;
	private readonly _preparations: ObjectPreparations | null;
	private readonly _perTicket: StreamLimit;
	private readonly _perViewer: StreamLimit;

	constructor(
		private readonly _deps: MediaStreamDeps,
		private readonly _signer: TicketSigner,
	) {
		const { config } = _deps;
		this._sharedState = _deps.host.sharedState !== false;
		this._store = this._sharedState ? _deps.store : undefined;
		this._fetch = _deps.fetch ?? ((input, init) => fetch(input, init));
		this._now = _deps.now ?? Date.now;
		this._log = _deps.log ?? (() => undefined);
		this._actions = new DownloadActions(this._fetch, this._now, UPSTREAM_HEADERS_TIMEOUT_MS, this._sharedState);
		this._modes = new HostModes(this._now, (origin, mode) => this._log("mode-changed", { origin, mode }));
		this._windows = new MediaWindows<Refusal>(config.windowBytes, config.windowCacheBytes);
		this._perTicket = new StreamLimit(config.streamsPerTicket);
		this._perViewer = new StreamLimit(config.streamsPerClient);
		this._preparations = this._store
			? new ObjectPreparations(this._store, {
					maxDownloads: config.maxDownloads,
					idleTimeoutMs: UPSTREAM_IDLE_TIMEOUT_MS,
					errorTtlMs: PREPARATION_ERROR_TTL_MS,
					now: this._now,
					onError: (oid, code, error) => this._log("cache-failed", { oid, code, error: String(error ?? "") }),
					detached: _deps.detached ?? ((work) => work()),
				})
			: null;
	}

	async issue(
		target: { remote: LfsRemote; remoteKey?: string; viewer?: string },
		object: MediaObject,
	): Promise<IssueResult> {
		const handle = target.remoteKey ? null : await this._vault.handleOf(target.remote);
		const remoteKey = target.remoteKey ?? `${VAULT_KEY_PREFIX}${handle}`;

		const result = await this._actions.get(remoteKey, target.remote, object);
		if (result.kind === "failed") {
			this._logBatchFailure(object.oid, result);
			// The viewer reads the repository already: a host that refuses the batch may still let git pull the object.
			if (isDenied(result)) return { kind: "refused", status: 501 };
			return { kind: "refused", status: isMissingObject(result) ? 404 : 502 };
		}
		const probe = await this._learnMode(
			remoteKey,
			result.action,
			AbortSignal.timeout(UPSTREAM_HEADERS_TIMEOUT_MS),
		).catch((error: unknown) => {
			this._log("upstream-failed", { oid: object.oid, reason: "probe-network", error: String(error) });
			return null;
		});
		const hostMode = probe?.kind === "mode" ? probe.mode : undefined;
		if (hostMode === "full" && !this._preparations) {
			this._log("upstream-failed", { oid: object.oid, reason: "range-unsupported" });
			return { kind: "refused", status: 501 };
		}

		const viewer = target.viewer ? await this._signer.viewerKey(target.viewer) : undefined;
		const issued = await this._signer.issue({ remote: remoteKey, ...object, viewer }, this._now());
		if (handle) this._vault.put(handle, target.remote, issued.expiresAt, this._now());
		this._log("ticket-issued", { oid: object.oid });
		return { kind: "issued", ...issued, hostMode };
	}

	async handle(request: Request, path: string, peer: string | null): Promise<Response> {
		const startedAt = this._now();
		const client = clientAddress(request.headers.get("x-forwarded-for"), peer, this._deps.config.trustedProxyHops);
		const route = loggedRoute(path);
		const response = await this._route(request, path, client).catch((error: unknown) => {
			this._log("failed", { route, error: String(error) });
			return plain(500);
		});
		this._log("served", {
			method: request.method,
			route,
			status: response.status,
			durationMs: this._now() - startedAt,
		});
		return response;
	}

	private async _route(request: Request, path: string, client: string | null): Promise<Response> {
		if (path === "ticket") {
			if (!this._deps.host.authorize) return plain(404);
			if (request.method !== "POST") return plain(405, { Allow: "POST" });
			return this._ticket(request);
		}

		const match = TICKET_PATH.exec(path);
		if (!match) return plain(404);
		if (request.method !== "GET" && request.method !== "HEAD") return plain(405, { Allow: "GET, HEAD" });

		const [, value, status] = match;
		const verified = await this._signer.verify(value, this._now());
		if (verified.kind === "rejected") return plain(verified.reason === "malformed" ? 403 : 410);
		const { ticket } = verified;

		const target = await this._target(ticket);
		if (!target) return plain(410);
		if (status) return this._status(ticket, target, request.signal);
		if (request.method === "HEAD")
			return new Response(null, {
				status: 200,
				headers: this._headers(ticket, { "Content-Length": String(ticket.size) }),
			});

		const releaseTicket = this._perTicket.take(value);
		const viewer = ticket.viewer ? `viewer:${ticket.viewer}` : `address:${client ?? "unknown"}`;
		const releaseViewer = releaseTicket && this._perViewer.take(viewer);
		if (!releaseTicket || !releaseViewer) {
			releaseTicket?.();
			this._log("refused", {
				oid: ticket.oid,
				status: 429,
				reason: releaseTicket ? "viewer-streams" : "ticket-streams",
			});
			return plain(429, { "Retry-After": RETRY_AFTER_SECONDS });
		}
		const release = () => {
			releaseTicket();
			releaseViewer();
		};
		const onStreamEnd = (error?: unknown) => {
			release();
			if (error !== undefined) this._log("failed", { route: "stream", oid: ticket.oid, error: String(error) });
		};

		const response = await this._stream(request, ticket, target).catch((error: unknown) => {
			release();
			throw error;
		});
		if (!response.body) {
			release();
			return response;
		}
		return new Response(onBodyEnd(response.body, onStreamEnd), {
			status: response.status,
			headers: response.headers,
		});
	}

	private async _ticket(request: Request): Promise<Response> {
		const text = await readCapped(request, MAX_TICKET_REQUEST_BYTES);
		if (text === null) return plain(413);

		let body: Record<string, unknown>;
		try {
			body = JSON.parse(text);
		} catch {
			return plain(400);
		}
		if (!body || typeof body !== "object" || Array.isArray(body)) return plain(400);
		const { oid, size, mime, ...fields } = body;
		if (!isMediaOid(oid) || !isMediaSize(size) || !isMediaMime(mime)) return plain(400);

		const object: MediaObject = { oid, size, mime };
		const grant = await this._deps.host.authorize(request, { ...object, fields });
		if (grant.kind === "refused") return plain(grant.status);

		const issued = await this.issue(grant, object);
		if (issued.kind === "refused") return plain(issued.status);
		return json(200, { url: `v/${issued.ticket}`, expiresAt: issued.expiresAt, hostMode: issued.hostMode });
	}

	private async _target(ticket: Ticket): Promise<Target | null> {
		const key = ticket.remote;
		const remote = key.startsWith(VAULT_KEY_PREFIX)
			? this._vault.get(key.slice(VAULT_KEY_PREFIX.length), this._now())
			: await this._deps.host.resolveRemote?.(key);
		return remote ? { remoteKey: key, remote } : null;
	}

	private async _action(ticket: Ticket, target: Target): Promise<ActionResult> {
		const result = await this._actions.get(target.remoteKey, target.remote, ticket);
		if (result.kind === "failed") this._logBatchFailure(ticket.oid, result);
		return result;
	}

	// Where callers name the host, a batch could name any origin: its answer counts only for the remote that named it.
	private _modeScope(remoteKey: string): string | undefined {
		return this._sharedState ? undefined : remoteKey;
	}

	private async _learnMode(remoteKey: string, action: LfsDownloadAction, signal: AbortSignal) {
		const origin = new URL(action.href).origin;
		const scope = this._modeScope(remoteKey);
		const known = this._modes.get(origin, scope);
		if (known) return { kind: "mode" as const, mode: known };
		const probe = await probeHostMode(action, signal, this._fetch);
		if (probe.kind === "mode") this._modes.set(origin, probe.mode, scope);
		return probe;
	}

	private async _status(ticket: Ticket, target: Target, signal: AbortSignal): Promise<Response> {
		for (let attempt = 0; attempt < 2; attempt++) {
			const result = await this._action(ticket, target);
			if (result.kind === "failed")
				return isMissingObject(result)
					? json(404, { state: "error", code: "not_found" })
					: this._failure("upstream");

			const timed = deadline(signal, UPSTREAM_HEADERS_TIMEOUT_MS);
			const probe = await this._learnMode(target.remoteKey, result.action, timed.controller.signal).catch(
				(error: unknown) => ({
					kind: "error" as const,
					error,
				}),
			);
			timed.clear();
			if (probe.kind === "error") {
				this._log("upstream-failed", { oid: ticket.oid, reason: "probe-network", error: String(probe.error) });
				return this._failure("upstream");
			}
			if (probe.kind === "failed") {
				if (result.fromCache && attempt === 0 && STALE_HREF_STATUSES.has(probe.status)) {
					this._actions.invalidate(target.remoteKey, ticket.oid);
					continue;
				}
				this._log("upstream-failed", { oid: ticket.oid, reason: "probe-status", status: probe.status });
				return this._failure("upstream");
			}
			if (probe.mode === "range") return json(200, { state: "ready" });
			return this._preparationResponse(ticket, await this._prepare(ticket, target));
		}
		return this._failure("upstream");
	}

	private _preparationResponse(ticket: Ticket, preparation: Preparation | null): Response {
		if (!preparation) {
			this._log("upstream-failed", { oid: ticket.oid, reason: "range-unsupported" });
			return this._failure("range_unsupported");
		}
		if (preparation.state === "error") return this._failure(preparation.code);
		return json(200, preparation);
	}

	private _prepare(ticket: Ticket, target: Target): Promise<Preparation | null> {
		if (!this._preparations) return Promise.resolve(null);
		const open: OpenObject = async (signal) => {
			const result = await this._action(ticket, target);
			if (result.kind === "failed") return { failed: "upstream" };
			const response = await fetchFollowingRedirects(
				result.action.href,
				downloadHeaders(result.action, null),
				signal,
				this._fetch,
			);
			if (response.status !== 200 || !response.body) {
				await response.body?.cancel();
				if (STALE_HREF_STATUSES.has(response.status)) this._actions.invalidate(target.remoteKey, ticket.oid);
				return { failed: "upstream" };
			}
			const length = Number(response.headers.get("content-length"));
			return {
				body: response.body,
				length: Number.isSafeInteger(length) && response.headers.has("content-length") ? length : null,
			};
		};
		return this._preparations.prepare(ticket.oid, ticket.size, open);
	}

	private async _stream(request: Request, ticket: Ticket, target: Target): Promise<Response> {
		// An ignored `Range` is served as `bytes=0-`, and any answer is a window at most: a whole video in one answer is
		// memory a server on Bun cannot hold back from a slow reader.
		const range = parseRangeHeader(request.headers.get("range")) ?? FROM_START;
		const span = resolveRange(range, ticket.size);
		if (!span) return this._unsatisfiable(ticket);

		const key = objectKey(target.remoteKey, ticket.oid);
		const scope = this._modeScope(target.remoteKey);
		for (let attempt = 0; attempt < 2; attempt++) {
			const result = await this._action(ticket, target);
			if (result.kind === "failed") return plain(isMissingObject(result) ? 404 : 502);
			const origin = new URL(result.action.href).origin;
			if (this._modes.get(origin, scope) === "full") return this._fromDisk(ticket, target, range);

			const open = this._windowOpener(result.action, ticket.size);
			const found = await this._windowAt(key, span.start, ticket.size, open, request.signal);
			if (found.kind === "aborted") return plain(499);
			if (found.kind === "busy") {
				this._log("refused", { oid: ticket.oid, status: 503, reason: "window-memory" });
				return plain(503, { "Retry-After": RETRY_AFTER_SECONDS });
			}
			if (found.kind === "window") {
				this._modes.set(origin, "range", scope);
				return this._partial(ticket, span, found.acquired);
			}

			const refusal = found.reason;
			if (refusal.kind === "stale" && result.fromCache && attempt === 0) {
				this._actions.invalidate(target.remoteKey, ticket.oid);
				continue;
			}
			if (refusal.kind === "no-range") {
				this._log("upstream-failed", { oid: ticket.oid, reason: "range-answered-200", origin });
				this._modes.recheck(origin, scope);
				return this._fromDisk(ticket, target, range);
			}
			if (refusal.kind === "unsatisfiable") return this._unsatisfiable(ticket);
			this._log("upstream-failed", {
				oid: ticket.oid,
				reason: refusal.kind,
				status: refusal.kind === "status" ? refusal.status : undefined,
				error: refusal.kind === "network" ? String(refusal.error) : undefined,
			});
			return plain(502);
		}
		return plain(502);
	}

	// A host may answer a shorter range than planned: a request that joined the opening window asks again.
	private async _windowAt(
		key: string,
		offset: number,
		size: number,
		open: OpenWindow<Refusal>,
		signal: AbortSignal,
	): Promise<
		| { kind: "window"; acquired: HeldWindow }
		| { kind: "refused"; reason: Refusal }
		| { kind: "busy" }
		| { kind: "aborted" }
	> {
		for (let attempt = 0; attempt < 3; attempt++) {
			if (signal.aborted) return { kind: "aborted" };
			const acquired = this._windows.acquire(key, offset, size, open, this._now());
			if (!acquired) return { kind: "busy" };

			const onAbort = () => acquired.abandon();
			signal.addEventListener("abort", onAbort, { once: true });
			const opening = await acquired.window.opened;
			signal.removeEventListener("abort", onAbort);

			if (signal.aborted) {
				acquired.abandon();
				return { kind: "aborted" };
			}
			if (opening.kind === "refused") {
				acquired.release();
				return opening;
			}
			if (offset <= acquired.window.end) return { kind: "window", acquired };
			acquired.release();
		}
		return { kind: "refused", reason: { kind: "window-moved" } };
	}

	private _windowOpener(action: LfsDownloadAction, size: number): OpenWindow<Refusal> {
		return async (span, signal) => {
			const timed = deadline(signal, UPSTREAM_HEADERS_TIMEOUT_MS);
			try {
				const response = await fetchFollowingRedirects(
					action.href,
					downloadHeaders(action, `bytes=${span.start}-${span.end}`),
					timed.controller.signal,
					this._fetch,
				);
				return await this._opening(response, span, size, timed.controller);
			} catch (error) {
				return { kind: "refused", reason: { kind: "network", error } };
			} finally {
				timed.clear();
			}
		};
	}

	private async _opening(
		upstream: Response,
		span: ByteSpan,
		size: number,
		idle: AbortController,
	): Promise<WindowOpening<Refusal>> {
		const refuse = async (reason: Refusal): Promise<WindowOpening<Refusal>> => {
			await upstream.body?.cancel().catch(() => undefined);
			return { kind: "refused", reason };
		};

		const answered = CONTENT_RANGE.exec(upstream.headers.get("content-range") ?? "");
		const start = Number(answered?.[1]);
		const end = Number(answered?.[2]);
		if (
			upstream.status === 206 &&
			answered &&
			start === span.start &&
			end >= start &&
			end <= span.end &&
			upstream.body
		) {
			if (answered[3] !== "*" && Number(answered[3]) !== size) return refuse({ kind: "size-mismatch" });
			return {
				kind: "body",
				span: { start, end },
				body: guardIdle(upstream.body, UPSTREAM_IDLE_TIMEOUT_MS, idle),
			};
		}
		if (upstream.status === 200) return refuse({ kind: "no-range" });
		if (upstream.status === 416) return refuse({ kind: "unsatisfiable" });
		if (STALE_HREF_STATUSES.has(upstream.status)) return refuse({ kind: "stale" });
		return refuse({ kind: "status", status: upstream.status });
	}

	private _partial(ticket: Ticket, span: ByteSpan, acquired: HeldWindow): Response {
		const end = Math.min(span.end, acquired.window.end);
		const served = { start: span.start, end };
		return new Response(acquired.window.read(span.start, end, acquired, this._now()), {
			status: 206,
			headers: this._headers(ticket, {
				"Content-Range": contentRange(served, ticket.size),
				"Content-Length": String(end - span.start + 1),
			}),
		});
	}

	private async _fromDisk(ticket: Ticket, target: Target, range: RequestedRange): Promise<Response> {
		const object = await this._store?.get(ticket.oid);
		if (!object) {
			const preparation = await this._prepare(ticket, target);
			if (!preparation) return plain(502);
			return plain(preparation.state === "error" ? 502 : 503, { "Retry-After": RETRY_AFTER_SECONDS });
		}

		const asked = resolveRange(range, object.size);
		if (!asked) return this._unsatisfiable(ticket);
		const span = windowOf(asked, this._deps.config.windowBytes);
		return new Response(object.slice(span.start, span.end + 1), {
			status: 206,
			headers: this._headers(ticket, {
				"Content-Range": contentRange(span, object.size),
				"Content-Length": String(span.end - span.start + 1),
			}),
		});
	}

	// A player reads the video whole on these codes; one that cannot is told the video is unavailable.
	private _failure(code: string): Response {
		const isWholeRead = code === "upstream" || code === "range_unsupported";
		const told = isWholeRead && this._deps.host.wholeReadFallback === false ? "unavailable" : code;
		return json(502, { state: "error", code: told });
	}

	private _unsatisfiable(ticket: Ticket): Response {
		return plain(416, { "Content-Range": unsatisfiedRange(ticket.size) });
	}

	private _headers(ticket: Ticket, extra: Record<string, string>): Headers {
		const maxAge = Math.max(0, ticket.exp - Math.floor(this._now() / 1000));
		return new Headers({
			"Content-Type": ticket.mime,
			"X-Content-Type-Options": "nosniff",
			"Content-Security-Policy": "sandbox; default-src 'none'",
			"Accept-Ranges": "bytes",
			ETag: `"${ticket.oid}"`,
			"Cache-Control": `private, max-age=${maxAge}`,
			...extra,
		});
	}

	private _logBatchFailure(oid: string, failure: LfsBatchFailure) {
		this._log("upstream-failed", {
			oid,
			reason: `batch-${failure.reason}`,
			status: failure.reason === "http" ? failure.status : undefined,
			error: failure.reason === "network" ? String(failure.error) : undefined,
		});
	}
}

export const createMediaStream = async (deps: MediaStreamDeps): Promise<MediaStream> =>
	new MediaStream(deps, await TicketSigner.create(deps.config.ticketTtlSeconds, deps.config.ticketSecret));
