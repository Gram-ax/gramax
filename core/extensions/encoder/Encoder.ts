import { Buffer } from "buffer";
import crypto from "crypto";

export type TicketEncoding = "base64" | "hex";

const IV_LENGTH = 12;
const TAG_LENGTH = 16;
const LEGACY_IV_LENGTH = 16;

export class Encoder {
	private _ticketChar = ":";
	private _dataChar = "|_|-|_|";

	public encode(data: string[], accessToken: string, encoding: TicketEncoding = "base64"): string {
		// const iv = crypto.randomBytes(IV_LENGTH);
		const iv = Buffer.from(globalThis.crypto.getRandomValues(new Uint8Array(IV_LENGTH)));
		const cipher = crypto.createCipheriv("aes-256-gcm", this._key(accessToken), iv, {
			authTagLength: TAG_LENGTH,
		});
		const encrypted = cipher.update(data.join(this._dataChar), "utf8", encoding) + cipher.final(encoding);
		return [iv.toString(encoding), encrypted, cipher.getAuthTag().toString(encoding)].join(this._ticketChar);
	}

	public decode(
		accessToken: string,
		ticket: string,
		encoding: TicketEncoding = "base64",
		acceptLegacy = true,
	): string[] {
		if (!accessToken || !ticket) return null;
		const [ivPart, encrypted, tagPart, extra] = ticket.split(this._ticketChar);
		if (tagPart === undefined) return acceptLegacy ? this._decodeLegacy(accessToken, ticket, encoding) : null;
		if (extra !== undefined || !encrypted) return null;

		const iv = this._bytes(ivPart, encoding, IV_LENGTH);
		const tag = this._bytes(tagPart, encoding, TAG_LENGTH);
		if (!iv || !tag || !this._bytes(encrypted, encoding)) return null;

		try {
			const decipher = crypto.createDecipheriv("aes-256-gcm", this._key(accessToken), iv, {
				authTagLength: TAG_LENGTH,
			});
			decipher.setAuthTag(tag);
			const data = decipher.update(encrypted, encoding, "utf8") + decipher.final("utf8");
			return data.split(this._dataChar);
		} catch {
			return null;
		}
	}

	/**
	 * Reads tickets issued before the move to aes-256-gcm. Unauthenticated: a wrong key is caught
	 * only by the padding, so roughly one call in 256 returns garbage rather than null, and anyone
	 * holding the key can rewrite the first plaintext block by flipping the iv. Never call it where
	 * the plaintext it protects is guessable — see the share ticket path in TicketManager.
	 */
	private _decodeLegacy(accessToken: string, ticket: string, encoding: TicketEncoding): string[] {
		if (!accessToken || !ticket) return null;
		const [ivPart, encrypted, extra] = ticket.split(this._ticketChar);
		if (extra !== undefined || !encrypted) return null;

		const iv = this._bytes(ivPart, encoding, LEGACY_IV_LENGTH);
		if (!iv || !this._bytes(encrypted, encoding)) return null;

		try {
			const decipher = crypto.createDecipheriv("aes-256-cbc", this._key(accessToken), iv);
			const data = decipher.update(encrypted, encoding, "utf8") + decipher.final("utf8");
			return data.split(this._dataChar);
		} catch {
			return null;
		}
	}

	/**
	 * Decodes one ticket part, rejecting anything that is not its own canonical spelling —
	 * `Buffer.from` silently accepts whitespace, missing base64 padding and stray characters, which
	 * would let one ticket be written in unboundedly many ways.
	 */
	private _bytes(part: string, encoding: TicketEncoding, expectedLength?: number): Buffer {
		if (!part) return null;
		const bytes = Buffer.from(part, encoding);
		if (bytes.toString(encoding) !== part) return null;
		if (expectedLength !== undefined && bytes.length !== expectedLength) return null;
		return bytes;
	}

	private _key(accessToken: string): Buffer {
		return crypto.createHash("sha256").update(accessToken).digest();
	}
}
