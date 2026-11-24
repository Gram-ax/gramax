import { getExecutingEnvironment } from "@app/resolveModule/env";
import resolveModule from "@app/resolveModule/frontend";
import type { OpenApiRequestExecutor } from "@gramax/openapi-viewer";

/**
 * Sends Try it out through the desktop's own HTTP stack instead of the webview's `fetch`.
 *
 * A documented API knows nothing about Gramax and has no reason to return `Access-Control-Allow-Origin` for
 * it, so in the desktop app every Try it request died on CORS while the same request worked in the browser
 * version. An author could not check their own example without leaving the app.
 *
 * `httpFetch` is the Tauri HTTP plugin, and its signature is already the one the viewer asks for — a URL,
 * a `RequestInit`, a `Response` back. The request is made by Rust, outside the webview, so the browser's
 * same-origin rules never apply to it, and every response header is readable rather than the handful CORS
 * would expose.
 *
 * `supportsCookieHeader` is false, and that is a fact about the build rather than caution. The plugin drops
 * forbidden headers on the Rust side unless it is compiled with `unsafe-headers`, and `Cookie` is on that
 * list (`tauri-plugin-http/src/commands.rs`, `is_unsafe_header`); `apps/tauri/src-tauri/Cargo.toml` asks for
 * `cookies`, which is the jar, not the header. Claiming otherwise would make the viewer *require* cookie
 * parameters and then send a request without them: the reader fills a field in, the API answers 401, and the
 * curl shown beside it — which does carry the cookie — contradicts what was sent.
 *
 * The timeout is off. The default is thirty seconds, and a documented endpoint that generates a report or
 * exports a file outlives it; worse, the viewer classifies every failure by comparing origins, so a plain
 * timeout in the desktop app is reported as a CORS problem, which is the one thing it cannot be here.
 *
 * Everywhere but the desktop this is `undefined`, and the viewer keeps using plain `fetch` — see
 * `app/resolveModule/frontend/web.ts`, where `httpFetch` resolves to a function returning nothing.
 */
const openApiRequestExecutor: OpenApiRequestExecutor | undefined =
	getExecutingEnvironment() === "tauri"
		? {
				supportsCookieHeader: false,
				execute: (url, init) => resolveModule("httpFetch")(url, init, { timeout: { type: "off" } }),
			}
		: undefined;

export default openApiRequestExecutor;
