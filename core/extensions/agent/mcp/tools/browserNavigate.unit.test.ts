/** @jest-environment node */

import * as publicHttp from "../../browser/publicHttp";
import type { ToolExecutionContext } from "../tool";
import { runBrowserNavigate } from "./browserNavigate";

jest.mock("@app/resolveModule/env", () => ({
	...jest.requireActual("@app/resolveModule/env"),
	getExecutingEnvironment: jest.fn(() => "tauri"),
	isTauriMobile: jest.fn(() => false),
}));

const native = jest.fn();
const navigateDo = jest.fn();

const envelope = (metadata: object, body = "") =>
	new TextEncoder().encode(`${JSON.stringify(metadata)}\n${body}`).buffer;

const run = (url: string) =>
	runBrowserNavigate({
		app: {},
		commands: { agent: { browser: { navigate: { do: navigateDo } } } },
		input: { url },
		sessionId: "session",
	} as unknown as ToolExecutionContext);

beforeEach(() => {
	// biome-ignore lint/style/useNamingConvention: Tauri injects this global under an uppercase name
	(globalThis as { window?: unknown }).window = { __TAURI__: { core: { invoke: native } } };
	navigateDo.mockResolvedValue({ url: "opened" });
});

afterEach(() => {
	native.mockReset();
	navigateDo.mockReset();
	jest.restoreAllMocks();
	delete (globalThis as { window?: unknown }).window;
});

test("keeps the original URL when an unauthenticated probe redirects to a login page", async () => {
	const url = "https://portal.corp/dashboard";
	native
		.mockResolvedValueOnce(envelope({ status: 302, location: "/login", exceptionUsed: false, download: false }))
		.mockResolvedValueOnce(
			envelope({ status: 200, contentType: "text/html", exceptionUsed: false, download: false }),
		);

	const result = await run(url);

	expect(result.ok).toBe(true);
	expect(navigateDo).toHaveBeenCalledWith({ sessionId: "session", url });
});

test("opens trusted HTML pages with dots in the URL path in the real browser", async () => {
	const url = "https://en.wikipedia.org/wiki/Node.js";
	native.mockResolvedValueOnce(
		envelope({ status: 200, contentType: "text/html", exceptionUsed: false, download: false }),
	);

	const result = await run(url);

	expect(result.ok).toBe(true);
	expect(native).toHaveBeenCalledWith(
		"plugin:plugin-browser-session|public_get",
		expect.objectContaining({ url, probe: true }),
	);
	expect(navigateDo).toHaveBeenCalledWith({ sessionId: "session", url });
});

test("hands off 401 responses on trusted sites to the real browser", async () => {
	const url = "https://portal.corp/docs/secret.pdf";
	native.mockResolvedValueOnce(
		envelope({ status: 401, contentType: "application/pdf", exceptionUsed: false, download: true }),
	);

	const result = await run(url);

	expect(result.ok).toBe(true);
	expect(navigateDo).toHaveBeenCalledWith({ sessionId: "session", url });
});

test.each(["TEXT/HTML; charset=utf-8", "application/xhtml+xml"])(
	"routes %s pages through readPublicHtml when a certificate exception is used",
	async (contentType) => {
		const url = "https://untrusted.example/page";
		const html = "<html><body><p>Public page</p></body></html>";
		const spy = jest.spyOn(publicHttp, "readPublicHtml").mockReturnValue({
			url,
			title: "Public",
			accessibilityTree: "Public page",
			isBottomReached: true,
		});
		native.mockResolvedValueOnce(
			envelope({ status: 200, contentType, exceptionUsed: true, download: false }, html),
		);

		const result = await run(url);

		expect(spy).toHaveBeenCalledWith(html, url);
		expect(result.ok).toBe(true);
		expect(navigateDo).not.toHaveBeenCalled();
	},
);
