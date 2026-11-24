const upstream = process.env.GES_E2E_MINIO_UPSTREAM;
const token = process.env.GES_E2E_WIDGET_PROXY_TOKEN;
if (!upstream || !token) throw new Error("An isolated MinIO upstream and proxy token are required");
const modes = new Map<string, "stall" | "pass">();
const reads = new Map<string, number>();
const stalled = new Map<string, Set<() => void>>();

Bun.serve({
	hostname: "127.0.0.1",
	port: Number(process.env.GES_E2E_WIDGET_PROXY_PORT ?? 19002),
	idleTimeout: 60,
	async fetch(request) {
		const url = new URL(request.url);
		if (url.pathname === "/__control") {
			if (request.headers.get("x-proxy-token") !== token) return new Response(null, { status: 403 });
			const organization = url.searchParams.get("organization");
			if (!organization) return new Response(null, { status: 400 });
			if (request.method === "POST") {
				const mode = url.searchParams.get("mode");
				if (mode !== "stall" && mode !== "pass") return new Response(null, { status: 400 });
				modes.set(organization, mode);
				if (mode === "pass") {
					for (const release of stalled.get(organization) ?? []) release();
					stalled.delete(organization);
				}
			}
			return Response.json({ reads: reads.get(organization) ?? 0 });
		}
		const organization = decodeURIComponent(url.pathname).match(/\/organizations\/([^/]+)\//)?.[1];
		if (organization && request.method === "GET") reads.set(organization, (reads.get(organization) ?? 0) + 1);
		if (organization && modes.get(organization) === "stall") {
			await new Promise<void>((resolve) => {
				let entries = stalled.get(organization);
				if (!entries) {
					entries = new Set();
					stalled.set(organization, entries);
				}
				const release = () => {
					entries.delete(release);
					request.signal.removeEventListener("abort", release);
					resolve();
				};
				entries.add(release);
				request.signal.addEventListener("abort", release, { once: true });
				if (request.signal.aborted) release();
			});
			// A stalled write must never be replayed after the caller has timed out.
			return new Response(null, { status: 503 });
		}
		const destination = new URL(url.pathname + url.search, upstream);
		const headers = new Headers(request.headers);
		headers.set("host", url.host);
		return fetch(destination, {
			method: request.method,
			headers,
			body: request.method === "GET" || request.method === "HEAD" ? undefined : request.body,
			signal: request.signal,
			redirect: "manual",
		});
	},
});
