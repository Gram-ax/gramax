import cryptoJS from "crypto-js";
import Cookie from "./Cookie";

class MemoryCookie extends Cookie {
	private readonly _store = new Map<string, string>();

	set(name: string, value: string) {
		this._store.set(name, this._encrypt(value));
	}

	setRaw(name: string, value: string) {
		this._store.set(name, value);
	}

	remove(name: string) {
		this._store.delete(name);
	}

	get(name: string) {
		return this._decrypt(this._store.get(name));
	}

	exist(name: string) {
		return this._store.has(name);
	}

	getAllNames() {
		return [...this._store.keys()];
	}
}

const VALUE = JSON.stringify({ workspacePermission: ["ConfigureWorkspace"], padding: "x".repeat(300) });

describe("Cookie", () => {
	test.each([null, undefined, ""])("without a secret (%p) reads what it wrote", (secret) => {
		const cookie = new MemoryCookie(secret);
		cookie.set("user", VALUE);
		expect(cookie.get("user")).toBe(VALUE);
	});

	test("without a secret reads a legacy cookie encrypted with an empty secret", () => {
		const cookie = new MemoryCookie(null);
		cookie.setRaw("user", cryptoJS.AES.encrypt(VALUE, "").toString());
		expect(cookie.get("user")).toBe(VALUE);
	});

	test("with a secret reads what it wrote", () => {
		const cookie = new MemoryCookie("real-secret");
		cookie.set("user", VALUE);
		expect(cookie.get("user")).toBe(VALUE);
	});

	test.each([".", ""])("with a secret never returns a cookie encrypted with the public key %j", (key) => {
		const cookie = new MemoryCookie("real-secret");
		const accepted = Array.from({ length: 20 }, () => {
			cookie.setRaw("user", cryptoJS.AES.encrypt(VALUE, key).toString());
			return cookie.get("user");
		}).filter((value) => value === VALUE);
		expect(accepted).toEqual([]);
	});
});
