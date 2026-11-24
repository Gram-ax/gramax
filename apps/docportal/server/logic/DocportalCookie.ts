/** biome-ignore-all lint/suspicious/noExplicitAny: expected */
/** biome-ignore-all lint/style/useNamingConvention: out of scope */
import ServerCookie from "@ext/cookie/ServerCookie";
import { parseCookies, setCookie } from "nookies";
import type DocportalApiRequest from "./DocportalApiRequest";
import type DocportalApiResponse from "./DocportalApiResponse";

// The cookie `AuthManager` keeps the signed-in user in.
const USER_COOKIE_NAME = "user";

export default class DocportalCookie extends ServerCookie {
	constructor(
		secret: string,
		private _req: DocportalApiRequest,
		private _res: DocportalApiResponse,
	) {
		super(secret);
	}

	set(name: string, value: string, expires: number, options?: { encrypt: boolean }): void;
	set(name, value, expires = 12 * 30 * 24 * 60 * 60, options = { encrypt: true }) {
		setCookie({ res: this._res as any }, name, this.encrypt(value, name, !options.encrypt), {
			maxAge: expires,
			path: "/",
			sameSite: "lax",
			secure: this._isHttps(),
			// The session is read on the server only; script on the page, a plugin among them, has no use for it.
			httpOnly: name === USER_COOKIE_NAME,
		});
	}

	private _isHttps(): boolean {
		const forwarded = this._req.headers["x-forwarded-proto"];
		if (forwarded) return forwarded.split(",")[0].trim() === "https";
		return new URL(this._req.bunReq.url).protocol === "https:";
	}

	remove(name: string): void {
		this.set(name, "", 0);
	}

	get(name: string, decrypt?: boolean): string | undefined;
	get(name, decrypt = true) {
		const cookie = this._parse(this._req.headers.cookie, name);
		if (!cookie) return;

		return this.decrypt(decodeURIComponent(cookie), name, !decrypt);
	}

	exist(name: string): boolean {
		return !!this.get(name);
	}

	getAllNames(): string[] {
		return Object.keys(parseCookies({ req: this._req as any }));
	}

	protected encrypt(value: string, name: string, ignore: boolean): string {
		if (ignore) return value;
		return this._encrypt(value, name);
	}

	protected decrypt(value: string, name: string, ignore: boolean): string {
		if (ignore) return value;
		return this._decrypt(value, name);
	}
}
