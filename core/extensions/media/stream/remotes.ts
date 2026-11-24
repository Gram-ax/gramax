import { toBase64Url } from "./base64";
import {
	downloadHeaders,
	type Fetch,
	fetchFollowingRedirects,
	type LfsBatchResult,
	type LfsDownloadAction,
	type LfsRemote,
	requestLfsDownload,
} from "./lfs";
import { remember } from "./remember";

const REFRESH_BEFORE_EXPIRY_MS = 60 * 1000;
const MAX_ACTIONS = 1000;
const MAX_REMOTES = 10_000;
const HANDLE_BYTES = 16;
const MAX_MODES = 1000;
const MODE_TTL_MS = 60 * 60 * 1000;

export const objectKey = (remoteKey: string, oid: string) => `${remoteKey}\n${oid}`;

export class RemoteVault {
	private readonly _salt = crypto.getRandomValues(new Uint8Array(16));
	private readonly _remotes = new Map<string, { remote: LfsRemote; until: number }>();

	// The salt keeps a handle, which a ticket shows, from telling the token it stands for.
	async handleOf(remote: LfsRemote): Promise<string> {
		const identity = JSON.stringify([remote.batchUrl, Object.entries(remote.headers).sort()]);
		const salted = new Uint8Array([...this._salt, ...new TextEncoder().encode(identity)]);
		const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", salted));
		return `h.${toBase64Url(digest.slice(0, HANDLE_BYTES))}`;
	}

	put(handle: string, remote: LfsRemote, until: number, now: number) {
		this._dropExpired(now);
		const latest = Math.max(until, this._remotes.get(handle)?.until ?? 0);
		remember(this._remotes, handle, { remote, until: latest }, MAX_REMOTES);
	}

	get(handle: string, now: number): LfsRemote | null {
		this._dropExpired(now);
		const entry = this._remotes.get(handle);
		return entry && entry.until > now ? entry.remote : null;
	}

	// Remotes lie in the order their tickets were signed, so the expired ones come first.
	private _dropExpired(now: number) {
		for (const [handle, entry] of this._remotes) {
			if (entry.until > now) return;
			this._remotes.delete(handle);
		}
	}
}

export type ActionResult = LfsBatchResult & { fromCache?: boolean };

export class DownloadActions {
	private readonly _cache = new Map<string, LfsDownloadAction>();
	private readonly _pending = new Map<string, Promise<LfsBatchResult>>();

	constructor(
		private readonly _fetch: Fetch,
		private readonly _now: () => number,
		private readonly _timeoutMs: number,
		private readonly _trustsHosts: boolean,
	) {}

	async get(remoteKey: string, remote: LfsRemote, object: { oid: string; size: number }): Promise<ActionResult> {
		const key = objectKey(remoteKey, object.oid);
		const cached = this._cache.get(key);
		if (cached && cached.expiresAt - REFRESH_BEFORE_EXPIRY_MS > this._now())
			return { kind: "found", action: cached, fromCache: true };

		let pending = this._pending.get(key);
		if (!pending) {
			pending = this._request(key, remote, object);
			this._pending.set(key, pending);
		}
		return pending;
	}

	invalidate(remoteKey: string, oid: string) {
		this._cache.delete(objectKey(remoteKey, oid));
	}

	private async _request(key: string, remote: LfsRemote, object: { oid: string; size: number }) {
		try {
			const result = await requestLfsDownload(remote, object, {
				fetch: this._fetch,
				now: this._now(),
				signal: AbortSignal.timeout(this._timeoutMs),
				trustsHost: this._trustsHosts,
			});
			if (result.kind === "found") remember(this._cache, key, result.action, MAX_ACTIONS);
			return result;
		} finally {
			this._pending.delete(key);
		}
	}
}

export type HostMode = "range" | "full";

export type ProbeResult = { kind: "mode"; mode: HostMode } | { kind: "failed"; status: number };

// A 200 is asked again once, so a single odd answer does not send the host to the disk cache for an hour.
export const probeHostMode = async (
	action: LfsDownloadAction,
	signal: AbortSignal,
	fetchImpl: Fetch,
): Promise<ProbeResult> => {
	for (let attempt = 0; attempt < 2; attempt++) {
		const response = await fetchFollowingRedirects(
			action.href,
			downloadHeaders(action, "bytes=0-0"),
			signal,
			fetchImpl,
		);
		await response.body?.cancel();
		if (response.status === 206) return { kind: "mode", mode: "range" };
		if (response.status !== 200) return { kind: "failed", status: response.status };
	}
	return { kind: "mode", mode: "full" };
};

const modeKey = (origin: string, scope?: string) => (scope === undefined ? origin : objectKey(scope, origin));

export class HostModes {
	private readonly _modes = new Map<string, { mode: HostMode; until: number }>();

	constructor(
		private readonly _now: () => number,
		private readonly _onChange: (origin: string, mode: HostMode) => void,
	) {}

	get(origin: string, scope?: string): HostMode | undefined {
		const entry = this._modes.get(modeKey(origin, scope));
		return entry && entry.until > this._now() ? entry.mode : undefined;
	}

	set(origin: string, mode: HostMode, scope?: string) {
		const key = modeKey(origin, scope);
		const previous = this._modes.get(key)?.mode;
		remember(this._modes, key, { mode, until: this._now() + MODE_TTL_MS }, MAX_MODES);
		// Every caller of a scoped origin learns its mode anew: only an answer that differs from a known one is news.
		const learnedForScope = previous === undefined && scope !== undefined;
		if (previous !== mode && !learnedForScope) this._onChange(origin, mode);
	}

	recheck(origin: string, scope?: string) {
		this._modes.delete(modeKey(origin, scope));
	}
}
