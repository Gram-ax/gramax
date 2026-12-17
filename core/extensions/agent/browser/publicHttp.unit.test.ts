/** @jest-environment node */

import { getCertificateApproval } from "./certificateApproval";
import { isHtmlContentType, requestPublicPage } from "./publicHttp";

const native = jest.fn();
const sessionId = "session";
const command = "plugin:plugin-browser-session|public_get";
const url = "https://public.example/rates.pdf";
const redirect = "https://files.example/rates.pdf";
const fingerprintA = "a".repeat(64);
const fingerprintB = "b".repeat(64);

const envelope = (metadata: object, body = "") =>
	new TextEncoder().encode(`${JSON.stringify(metadata)}\n${body}`).buffer;

beforeEach(() => {
	// biome-ignore lint/style/useNamingConvention: Tauri injects this global under an uppercase name
	(globalThis as { window?: unknown }).window = { __TAURI__: { core: { invoke: native } } };
});

afterEach(() => {
	native.mockReset();
	delete (globalThis as { window?: unknown }).window;
});

test("waits for confirmation for a leaf certificate fingerprint at the redirected site", async () => {
	native
		.mockResolvedValueOnce(envelope({ status: 302, location: redirect }))
		.mockRejectedValueOnce({ kind: "certificate", fingerprint: fingerprintA, reason: "unknown issuer" })
		.mockResolvedValueOnce(envelope({ status: 200, contentType: "application/pdf", exceptionUsed: true }, "%PDF"));
	const download = requestPublicPage({ url, sessionId });
	await new Promise(setImmediate);

	const prompt = getCertificateApproval(sessionId);
	expect(prompt).toMatchObject({ host: "files.example" });
	expect(native).toHaveBeenCalledTimes(2);
	prompt?.answer(true);

	const result = await download;
	expect(native).toHaveBeenLastCalledWith(
		command,
		expect.objectContaining({
			url: redirect,
			approvedFingerprints: [fingerprintA],
		}),
	);
	expect(result.url).toBe(redirect);
	expect(await result.response.text()).toBe("%PDF");
	expect(getCertificateApproval(sessionId)).toBeNull();
});

test("accumulates multiple approved certificate fingerprints for the same origin before completing", async () => {
	native
		.mockRejectedValueOnce({ kind: "certificate", fingerprint: fingerprintA, reason: "unknown issuer" })
		.mockRejectedValueOnce({ kind: "certificate", fingerprint: fingerprintB, reason: "certificate expired" })
		.mockResolvedValueOnce(envelope({ status: 200, contentType: "text/plain", exceptionUsed: true }, "ok"));

	const download = requestPublicPage({ url, sessionId });
	await new Promise(setImmediate);
	getCertificateApproval(sessionId)?.answer(true);
	await new Promise(setImmediate);
	getCertificateApproval(sessionId)?.answer(true);

	const result = await download;
	expect(native).toHaveBeenNthCalledWith(1, command, expect.objectContaining({ approvedFingerprints: [] }));
	expect(native).toHaveBeenNthCalledWith(
		2,
		command,
		expect.objectContaining({ approvedFingerprints: [fingerprintA] }),
	);
	expect(native).toHaveBeenNthCalledWith(
		3,
		command,
		expect.objectContaining({ approvedFingerprints: [fingerprintA, fingerprintB] }),
	);
	expect(await result.response.text()).toBe("ok");
});

test("does not offer an exception when the certificate error is not overridable", async () => {
	native.mockRejectedValueOnce({ kind: "certificate", fingerprint: null, reason: "certificate revoked" });
	await expect(requestPublicPage({ url, sessionId })).rejects.toThrow(
		"Could not verify the site's certificate (certificate revoked)",
	);
	expect(getCertificateApproval(sessionId)).toBeNull();
	expect(native).toHaveBeenCalledTimes(1);
});

test("stopping a turn removes the warning and prevents its stale confirmation from retrying", async () => {
	native.mockRejectedValueOnce({ kind: "certificate", fingerprint: fingerprintA, reason: "certificate expired" });
	const abort = new AbortController();
	const download = requestPublicPage({ url, sessionId, signal: abort.signal });
	const rejection = expect(download).rejects.toHaveProperty("name", "AbortError");
	await new Promise(setImmediate);
	const prompt = getCertificateApproval(sessionId);
	expect(prompt).not.toBeNull();
	abort.abort();
	prompt?.answer(true);
	await rejection;
	expect(native).toHaveBeenCalledTimes(1);
	expect(getCertificateApproval(sessionId)).toBeNull();
});

test("does not offer an exception for a URL carrying query data", async () => {
	native.mockRejectedValueOnce({ kind: "certificate", fingerprint: fingerprintA, reason: "unknown issuer" });
	await expect(requestPublicPage({ url: `${url}?token=private`, sessionId })).rejects.toThrow(
		"Use a trusted connection",
	);
	expect(getCertificateApproval(sessionId)).toBeNull();
	expect(native).toHaveBeenCalledTimes(1);
});

test("detects HTML and XHTML content types case-insensitively", () => {
	expect(isHtmlContentType("text/html")).toBe(true);
	expect(isHtmlContentType("TEXT/HTML; charset=UTF-8")).toBe(true);
	expect(isHtmlContentType("application/xhtml+xml; charset=utf-8")).toBe(true);
	expect(isHtmlContentType("APPLICATION/XHTML+XML")).toBe(true);
	expect(isHtmlContentType("text/plain")).toBe(false);
	expect(isHtmlContentType("application/json")).toBe(false);
	expect(isHtmlContentType(null)).toBe(false);
});
