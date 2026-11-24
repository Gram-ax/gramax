/**
 * @jest-environment node
 */
import cryptoJS from "crypto-js";
import type DocportalApiRequest from "./DocportalApiRequest";
import type DocportalApiResponse from "./DocportalApiResponse";
import DocportalCookie from "./DocportalCookie";

const FORGED_PERMISSIONS = JSON.stringify({
	workspacePermission: { type: "strict", permissions: ["ConfigureWorkspace", "ReadWorkspace", "EditCatalog"] },
	catalogPermission: { type: "strict", permissions: [] },
	updateDate: "2099-01-01T00:00:00.000Z",
	catalogsProps: {},
});

// crypto-js does not verify PKCS7 padding, so a wrong-key decrypt of a short value returns "" in ~13% of tries
// instead of throwing, and the next fallback key is never tried. A value over 255 bytes leaves the wrong-key
// result 80+ random bytes, which are never valid UTF-8, so the fallback test stays deterministic.
const LEGACY_USER = JSON.stringify({ type: "enterprise", name: "Legacy User", padding: "x".repeat(300) });

const cookieFor = (secret: string | null, name: string, encrypted: string) =>
	new DocportalCookie(
		secret,
		{ headers: { cookie: `${name}=${encodeURIComponent(encrypted)}` } } as unknown as DocportalApiRequest,
		{} as DocportalApiResponse,
	);

const forge = (key: string, value = FORGED_PERMISSIONS) => cryptoJS.AES.encrypt(value, key).toString();

describe("DocportalCookie", () => {
	test("reads a cookie encrypted with the configured secret", () => {
		const cookie = cookieFor("real-secret", "user_permissions", forge("real-secret"));
		expect(cookie.get("user_permissions")).toBe(FORGED_PERMISSIONS);
	});

	test.each([".", ""])(
		"does not accept a cookie forged with the fallback key %j when a secret is configured",
		(key) => {
			// Each AES encryption draws a fresh salt, so try several forgeries as an attacker would.
			const accepted = Array.from({ length: 20 }, () =>
				cookieFor("real-secret", "user_permissions", forge(key)).get("user_permissions"),
			).filter((value) => value === FORGED_PERMISSIONS);

			expect(accepted).toEqual([]);
		},
	);

	test("without a secret reads a legacy cookie encrypted with an empty secret, every time", () => {
		const misread = Array.from({ length: 100 }, () =>
			cookieFor(null, "user", forge("", LEGACY_USER)).get("user"),
		).filter((value) => value !== LEGACY_USER);

		expect(misread).toEqual([]);
	});
});

describe("DocportalCookie.set", () => {
	// The jest setup stubs `window` everywhere, and `nookies` refuses an httpOnly cookie in what it takes for a browser.
	let window: PropertyDescriptor | undefined;
	beforeAll(() => {
		window = Object.getOwnPropertyDescriptor(globalThis, "window");
		delete (globalThis as { window?: unknown }).window;
	});
	afterAll(() => {
		if (window) Object.defineProperty(globalThis, "window", window);
	});

	const setCookieHeader = (name: string, headers: Record<string, string>, secure = true) => {
		const sent: string[] = [];
		const res = {
			getHeader: () => undefined,
			setHeader: (_: string, value: string | string[]) => sent.push(String(value)),
		};
		const req = { headers, bunReq: { url: `${secure ? "https" : "http"}://portal.example/` } };
		new DocportalCookie(
			"secret",
			req as unknown as DocportalApiRequest,
			res as unknown as DocportalApiResponse,
		).set(name, "value", 60);
		return sent.join(";");
	};

	test("keeps the session away from page scripts", () => {
		expect(setCookieHeader("user", {})).toContain("HttpOnly");
	});

	test("leaves the other cookies readable by the page", () => {
		expect(setCookieHeader("ui", {})).not.toContain("HttpOnly");
	});

	test("is SameSite=Lax, and Secure on https", () => {
		const header = setCookieHeader("user", {});
		expect(header).toContain("SameSite=Lax");
		expect(header).toContain("Secure");
	});

	test("is not Secure on http, so a local portal still keeps the session", () => {
		expect(setCookieHeader("user", {}, false)).not.toContain("Secure");
	});

	test("trusts the proxy about the scheme", () => {
		expect(setCookieHeader("user", { "x-forwarded-proto": "https" }, false)).toContain("Secure");
	});
});
