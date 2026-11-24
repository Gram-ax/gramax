// Compressing a stream means reading it to the end first; an endless one (indexing progress) would never be sent.
const isStream = (res: Response) => res.headers.get("Content-Type")?.startsWith("application/x-ndjson") === true;

const gzip = async (req: Request, res: Response): Promise<Response> => {
	if (!req.headers.get("Accept-Encoding")?.includes("gzip") || isStream(res)) return res;
	const compressed = Bun.gzipSync(await res.arrayBuffer());
	const headers = new Headers(res.headers);
	headers.set("Content-Encoding", "gzip");
	headers.set("Content-Length", String(compressed.byteLength));
	return new Response(compressed, { status: res.status, headers });
};

export default gzip;
