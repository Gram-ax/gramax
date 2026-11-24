/** biome-ignore-all lint/suspicious/noExplicitAny: out of scope */
/** biome-ignore-all lint/style/useNamingConvention: out of scope */
import type ApiRequest from "@core/Api/ApiRequest";
import type ApiResponse from "@core/Api/ApiResponse";
import ServerCookie from "@ext/cookie/ServerCookie";
import { parseCookies, setCookie } from "nookies";

export default class NodeCookie extends ServerCookie {
	constructor(
		secret: string,
		private _req: ApiRequest,
		private _res: ApiResponse,
	) {
		super(secret);
	}

	set(name: string, value: string, expires: number, options?: { encrypt: boolean }): void;
	set(name, value, expires = 12 * 30 * 24 * 60 * 60, options = { encrypt: true }) {
		setCookie({ res: this._res as any }, name, this.encrypt(value, name, !options.encrypt), {
			maxAge: expires,
			path: "/",
		});
	}

	remove(name: string): void {
		this.set(name, "", 0);
	}

	get(name: string, decrypt?: boolean): string | undefined;
	get(name, decrypt = true) {
		const cookie = this._parse(this._req?.headers?.cookie, name);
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
