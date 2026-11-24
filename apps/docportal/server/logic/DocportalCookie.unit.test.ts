/**
 * @jest-environment node
 */
import type DocportalApiRequest from "./DocportalApiRequest";
import type DocportalApiResponse from "./DocportalApiResponse";
import DocportalCookie from "./DocportalCookie";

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
			"0123456789abcdef".repeat(4),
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
