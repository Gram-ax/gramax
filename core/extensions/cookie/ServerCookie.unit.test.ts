import cryptoJS from "crypto-js";
import NodeCookie from "../../../app/resolveModule/backend/node/NodeCookie";
import DocportalCookie from "../../../apps/docportal/server/logic/DocportalCookie";

const secret = "0123456789abcdef0123456789abcdef";

// The jest setup stubs `window` everywhere, and `nookies` refuses an httpOnly cookie in what it takes for a browser.
let window: PropertyDescriptor | undefined;
beforeAll(() => {
	window = Object.getOwnPropertyDescriptor(globalThis, "window");
	delete (globalThis as { window?: unknown }).window;
});
afterAll(() => {
	if (window) Object.defineProperty(globalThis, "window", window);
});

describe.each([
	["Node", NodeCookie],
	["Bun docportal", DocportalCookie],
] as const)("%s server cookie", (_, CookieClass) => {
	const read = (value: string, name = "user", key = secret) =>
		new CookieClass(key, { headers: { cookie: `${name}=${encodeURIComponent(value)}` } } as never, null).get(name);
	const issue = (value: string, name = "user") => {
		const res = { getHeader: () => [], setHeader: jest.fn() };
		const req = { headers: {}, bunReq: { url: "http://portal.example/" } };
		new CookieClass(secret, req as never, res as never).set(name, value, 60);
		return decodeURIComponent(res.setHeader.mock.calls[0][1][0].match(/^[^=]+=([^;]*)/)[1]);
	};

	test.each([undefined, "", ".", "too-short", " ".repeat(32)])("refuses to work with a weak secret %j", (key) => {
		expect(() => new CookieClass(key, null, null)).toThrow("COOKIE_SECRET");
	});

	test.each(["", ".", secret])("rejects a crypto-js AES cookie forged with %j", (key) => {
		const forged = cryptoJS.AES.encrypt('{"type":"base","isLogged":true}', key).toString();
		expect(read(forged)).toBeUndefined();
	});

	test("reads back what it issued", () => {
		const value = '{"name":"Администратор"}';
		expect(read(issue(value))).toBe(value);
	});

	test("rejects a cookie issued with another secret", () => {
		expect(read(issue("session"), "user", "a".repeat(32))).toBeUndefined();
	});

	test.each([0, 1, 2])("rejects a modified part %i (iv, ciphertext, tag)", (index) => {
		const parts = issue("session").split(".");
		const bytes = Buffer.from(parts[index], "base64url");
		bytes[0] ^= 1;
		parts[index] = bytes.toString("base64url");
		expect(read(parts.join("."))).toBeUndefined();
	});

	test("rejects a value issued for another cookie name", () => {
		expect(read(issue('{"isLogged":true}', "ui"))).toBeUndefined();
	});
});
