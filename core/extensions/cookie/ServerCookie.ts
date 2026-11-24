import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import Cookie from "./Cookie";
import { validateCookieSecret } from "./validateCookieSecret";

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 12;

export default abstract class ServerCookie extends Cookie {
	private readonly _key: Buffer;

	constructor(secret: string) {
		super(secret);
		validateCookieSecret(secret);
		this._key = createHash("sha256").update(secret).digest();
	}

	// The cookie name is authenticated too: a value the server encrypted for one cookie must not pass as another.
	protected override _encrypt(value: string, name: string): string {
		const iv = randomBytes(IV_LENGTH);
		const cipher = createCipheriv(ALGORITHM, this._key, iv).setAAD(Buffer.from(name));
		const encrypted = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
		return [iv, encrypted, cipher.getAuthTag()].map((part) => part.toString("base64url")).join(".");
	}

	protected override _decrypt(value: string, name: string): string {
		try {
			const [iv, encrypted, tag] = value.split(".").map((part) => Buffer.from(part, "base64url"));
			const decipher = createDecipheriv(ALGORITHM, this._key, iv, { authTagLength: 16 });
			decipher.setAAD(Buffer.from(name)).setAuthTag(tag);
			return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString("utf8");
		} catch {
			return;
		}
	}
}
