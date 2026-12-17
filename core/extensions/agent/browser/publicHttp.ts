import { askForCertificateApproval } from "./certificateApproval";

const PUBLIC_GET_COMMAND = "plugin:plugin-browser-session|public_get";

type PublicResponse = {
	status: number;
	statusText: string | null;
	location: string | null;
	contentType: string | null;
	contentDisposition: string | null;
	exceptionUsed: boolean;
	download: boolean;
};

const getTauriInvoke = () => (typeof window !== "undefined" ? window.__TAURI__?.core?.invoke : undefined);

export const isHtmlContentType = (contentType?: string | null): boolean => {
	if (!contentType) return false;
	const mime = contentType.split(";")[0].trim().toLowerCase();
	return mime === "text/html" || mime === "application/xhtml+xml";
};

export const requestPublicPage = async ({
	url,
	sessionId,
	signal,
	probe = false,
	allowExceptions = true,
}: {
	url: string;
	sessionId: string;
	signal?: AbortSignal;
	probe?: boolean;
	allowExceptions?: boolean;
}) => {
	const invoke = getTauriInvoke();
	if (!invoke) throw new Error("Tauri invoke is unavailable");
	let target = new URL(url);
	let exceptionUsed = false;
	for (let redirects = 0; redirects <= 10; redirects++) {
		if (target.username || target.password) {
			target.username = "";
			target.password = "";
			throw new Error(`A trusted connection with configured sign-in is required: ${target.href}`);
		}
		const confirmed = new Set<string>();
		for (;;) {
			signal?.throwIfAborted();
			let raw: ArrayBuffer;
			try {
				raw = await invoke<ArrayBuffer>(PUBLIC_GET_COMMAND, {
					url: target.href,
					approvedFingerprints: [...confirmed],
					probe: probe && !exceptionUsed,
					allowExceptions,
				});
			} catch (error) {
				signal?.throwIfAborted();
				const failure = error as {
					kind?: string;
					fingerprint?: unknown;
					reason?: unknown;
					message?: string;
				} | null;
				if (failure?.kind !== "certificate") {
					throw new Error(`${failure?.message ?? String(error)} (${target.href})`);
				}
				const fingerprint =
					typeof failure.fingerprint === "string" && failure.fingerprint ? failure.fingerprint : null;
				const reason =
					typeof failure.reason === "string" && failure.reason
						? failure.reason
						: "certificate verification failed";
				if (!allowExceptions || target.search || !fingerprint || confirmed.has(fingerprint)) {
					throw new Error(
						`Could not verify the site's certificate (${reason}): ${target.href}. Use a trusted connection.`,
					);
				}
				const approved = await askForCertificateApproval(sessionId, target.host, signal);
				if (!approved)
					throw new Error(
						`The user declined the certificate exception for ${target.href}. Do not retry this action.`,
					);
				confirmed.add(fingerprint);
				continue;
			}
			signal?.throwIfAborted();
			const bytes = new Uint8Array(raw);
			const separator = bytes.indexOf(10);
			const metadata = JSON.parse(new TextDecoder().decode(bytes.subarray(0, separator))) as PublicResponse;
			exceptionUsed ||= metadata.exceptionUsed;
			if ([301, 302, 303, 307, 308].includes(metadata.status) && metadata.location) {
				target = new URL(metadata.location, target);
				if (exceptionUsed && target.protocol !== "https:") {
					throw new Error(`The site redirected to an unencrypted address: ${target.href}`);
				}
				break;
			}

			if (
				(metadata.status < 200 || metadata.status >= 300) &&
				(exceptionUsed || (!probe && [401, 407].includes(metadata.status)))
			) {
				const auth = [401, 407].includes(metadata.status);
				throw new Error(
					`HTTP ${metadata.status} ${metadata.statusText ?? ""}: ${target.href}.${auth ? " The site requires sign-in. A trusted connection with configured sign-in is required." : ""}`,
				);
			}

			const headers = new Headers();
			if (metadata.contentType) headers.set("content-type", metadata.contentType);
			if (metadata.contentDisposition) headers.set("content-disposition", metadata.contentDisposition);
			const response = new Response(
				[204, 205, 304].includes(metadata.status) ? null : bytes.subarray(separator + 1),
				{
					status: metadata.status,
					statusText: metadata.statusText ?? "",
					headers,
				},
			);
			return { url: target.href, response, exceptionUsed, download: metadata.download };
		}
	}
	throw new Error(`Too many redirects: ${target.href}`);
};

export const readPublicHtml = (html: string, url: string) => {
	// Templates are inert. The page cannot run code, load resources or collect input.
	const template = document.createElement("template");
	template.innerHTML = html;
	const page = template.content;
	if (page.querySelector('input[type="password" i]')) {
		throw new Error(`The site requires sign-in: ${url}. A trusted connection with configured sign-in is required.`);
	}

	const title = page.querySelector("title")?.textContent?.trim() ?? "";
	for (const element of page.querySelectorAll("head, title, script, style, template")) element.remove();
	for (const anchor of page.querySelectorAll("a[href]")) {
		try {
			const href = new URL(anchor.getAttribute("href"), url);
			if (["http:", "https:"].includes(href.protocol) && !href.username && !href.password) {
				anchor.append(` (${href.href}) `);
			}
		} catch {
			// Ignore malformed links.
		}
	}
	return {
		url,
		title,
		accessibilityTree: (page.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 60_000),
		isBottomReached: true,
	};
};
