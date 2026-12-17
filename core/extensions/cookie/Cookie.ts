import { logWarn } from "@ext/loggers/opentelemetry";
import cryptoJS from "crypto-js";

const NO_SECRET = ".";
const PUBLIC_SECRETS = [NO_SECRET, ""];

export default abstract class Cookie {
	abstract set(name: string, value: string, expires?: number): void;
	abstract remove(name: string): void;
	abstract get(name: string): string;
	abstract exist(name: string): boolean;
	abstract getAllNames(): string[];

	private _secret: string;

	constructor(secret: string) {
		this._secret = secret || NO_SECRET;
	}

	protected _encrypt(value: string, _name?: string): string {
		return this._baseEncrypt(value, this._secret);
	}

	protected _decrypt(value: string, _name?: string): string {
		let lastError: unknown;
		for (const secret of this._decryptionSecrets()) {
			try {
				return this._baseDecrypt(value ?? "", secret);
			} catch (e) {
				lastError = e;
			}
		}
		logWarn("cookie-decrypt-failed", lastError);
	}

	// "." (no secret) and "" (an empty secret before it became ".") are public keys. A server reads cookies
	// the client sends, so once a real secret is set they would let anyone forge one.
	protected _decryptionSecrets(): string[] {
		return this._secret === NO_SECRET ? PUBLIC_SECRETS : [this._secret];
	}

	// For stores only the local app writes to, where reading values from older builds is worth keeping.
	protected _decryptionSecretsWithPublicFallback(): string[] {
		return [this._secret, ...PUBLIC_SECRETS.filter((secret) => secret !== this._secret)];
	}

	protected _baseDecrypt(value: string, secret: string): string {
		return cryptoJS.AES.decrypt(value ?? "", secret).toString(cryptoJS.enc.Utf8);
	}

	protected _baseEncrypt(value: string, secret: string): string {
		return cryptoJS.AES.encrypt(value, secret).toString();
	}

	protected _parse(cookieString: string, name: string) {
		const reg = new RegExp(`${name}=([^;]*)($|;)`);
		return reg.exec(cookieString)?.[1];
	}
}
