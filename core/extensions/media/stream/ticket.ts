import { toBase64Url } from "./base64";

export const MEDIA_MIMES = ["video/mp4", "video/webm"] as const;
export type MediaMime = (typeof MEDIA_MIMES)[number];

export interface MediaObject {
	oid: string;
	size: number;
	mime: MediaMime;
}

export interface Ticket extends MediaObject {
	remote: string;
	exp: number;
	viewer?: string;
}

export type TicketVerification =
	| { kind: "valid"; ticket: Ticket }
	| { kind: "rejected"; reason: "malformed" | "bad-signature" | "expired" };

export interface IssuedTicket {
	ticket: string;
	expiresAt: number;
}

const VERSION = "m1";
const PAYLOAD_FIELDS = 7;
const MIN_SECRET_BYTES = 32;
const MAX_REMOTE_LENGTH = 512;
const OID = /^[0-9a-f]{64}$/;
const REMOTE = /^[\x21-\x7e]+$/;
const BASE64URL = /^[A-Za-z0-9_-]+$/;

const encoder = new TextEncoder();
const decoder = new TextDecoder();

export const isMediaOid = (value: unknown): value is string => typeof value === "string" && OID.test(value);

export const isMediaMime = (value: unknown): value is MediaMime =>
	typeof value === "string" && (MEDIA_MIMES as readonly string[]).includes(value);

const isNonNegativeInteger = (value: unknown): value is number =>
	typeof value === "number" && Number.isSafeInteger(value) && value >= 0;

export const isMediaSize = isNonNegativeInteger;

const isRemote = (value: unknown): value is string =>
	typeof value === "string" && value.length <= MAX_REMOTE_LENGTH && REMOTE.test(value);

const VIEWER_KEY_BYTES = 16;
const VIEWER = /^[A-Za-z0-9_-]{22}$/;
const isViewer = (value: unknown): value is string => typeof value === "string" && VIEWER.test(value);

// Only the canonical spelling is read: the spare bits of the last character would give one ticket four spellings, and
// the stream limit four times its streams.
const fromBase64Url = (value: string): Uint8Array | null => {
	if (!BASE64URL.test(value)) return null;
	let bytes: Uint8Array;
	try {
		bytes = Uint8Array.from(atob(value.replace(/-/g, "+").replace(/_/g, "/")), (char) => char.charCodeAt(0));
	} catch {
		return null;
	}
	return toBase64Url(bytes) === value ? bytes : null;
};

const parsePayload = (bytes: Uint8Array): Ticket | null => {
	let fields: unknown;
	try {
		fields = JSON.parse(decoder.decode(bytes));
	} catch {
		return null;
	}
	if (!Array.isArray(fields) || fields.length !== PAYLOAD_FIELDS) return null;
	const [version, remote, oid, size, mime, exp, viewer] = fields;
	if (version !== VERSION || !isRemote(remote) || !isMediaOid(oid) || !isMediaSize(size)) return null;
	if (!isMediaMime(mime) || !isNonNegativeInteger(exp)) return null;
	if (viewer === null) return { remote, oid, size, mime, exp };
	return isViewer(viewer) ? { remote, oid, size, mime, exp, viewer } : null;
};

export class TicketSigner {
	private constructor(
		private readonly _key: CryptoKey,
		private readonly _ttlSeconds: number,
	) {}

	static async create(ttlSeconds: number, secret?: string): Promise<TicketSigner> {
		if (secret !== undefined && encoder.encode(secret).length < MIN_SECRET_BYTES)
			throw new Error(`media ticket secret is shorter than ${MIN_SECRET_BYTES} bytes`);
		const raw = secret === undefined ? crypto.getRandomValues(new Uint8Array(32)) : encoder.encode(secret);
		const key = await crypto.subtle.importKey("raw", raw, { name: "HMAC", hash: "SHA-256" }, false, [
			"sign",
			"verify",
		]);
		return new TicketSigner(key, ttlSeconds);
	}

	// Keyed, as a ticket travels in a shareable URL: a bare hash of a user id is found by hashing the ids one knows.
	async viewerKey(id: string): Promise<string> {
		const mac = new Uint8Array(await crypto.subtle.sign("HMAC", this._key, encoder.encode(`viewer\n${id}`)));
		return toBase64Url(mac.slice(0, VIEWER_KEY_BYTES));
	}

	async issue(fields: Omit<Ticket, "exp">, nowMs: number): Promise<IssuedTicket> {
		const exp = Math.floor(nowMs / 1000) + this._ttlSeconds;
		const ticket = { ...fields, exp };
		if (!isRemote(ticket.remote) || !isMediaOid(ticket.oid) || !isMediaSize(ticket.size))
			throw new Error("media ticket: invalid fields");
		if (!isMediaMime(ticket.mime)) throw new Error("media ticket: unsupported mime");
		if (ticket.viewer !== undefined && !isViewer(ticket.viewer)) throw new Error("media ticket: invalid viewer");

		const signed = [VERSION, ticket.remote, ticket.oid, ticket.size, ticket.mime, exp, ticket.viewer ?? null];
		const payload = encoder.encode(JSON.stringify(signed));
		const signature = new Uint8Array(await crypto.subtle.sign("HMAC", this._key, payload));
		return { ticket: `${toBase64Url(payload)}.${toBase64Url(signature)}`, expiresAt: exp * 1000 };
	}

	// The signature is checked before the expiry: only a genuine ticket can be reported `expired`.
	async verify(value: string, nowMs: number): Promise<TicketVerification> {
		const parts = value.split(".");
		const payload = parts.length === 2 ? fromBase64Url(parts[0]) : null;
		const signature = parts.length === 2 ? fromBase64Url(parts[1]) : null;
		if (!payload || !signature) return { kind: "rejected", reason: "malformed" };

		if (!(await crypto.subtle.verify("HMAC", this._key, signature, payload)))
			return { kind: "rejected", reason: "bad-signature" };

		const ticket = parsePayload(payload);
		if (!ticket) return { kind: "rejected", reason: "malformed" };
		if (ticket.exp * 1000 <= nowMs) return { kind: "rejected", reason: "expired" };
		return { kind: "valid", ticket };
	}
}
