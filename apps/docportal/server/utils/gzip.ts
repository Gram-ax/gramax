const STREAM_MIME = "application/x-ndjson";

const gzip = async (req: Request, res: Response): Promise<Response> => {
	if (!req.headers.get("Accept-Encoding")?.includes("gzip")) return res;
	if (res.status === 204 || res.status === 304) return res;
	// A stream is sent as it is produced; compressing it here would wait for its end, and some have none.
	if (res.headers.get("Content-Type")?.includes(STREAM_MIME)) return res;
	// Video does not shrink, and compressing a file served by ranges would hold all of it in memory.
	if (res.headers.get("Content-Type")?.startsWith("video/") || res.headers.has("Accept-Ranges")) return res;

	const compressed = Bun.gzipSync(await res.arrayBuffer());
	const headers = new Headers(res.headers);
	headers.set("Content-Encoding", "gzip");
	headers.set("Content-Length", String(compressed.byteLength));
	return new Response(compressed, { status: res.status, headers });
};

export default gzip;
