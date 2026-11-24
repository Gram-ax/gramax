import type { IncomingHttpHeaders, IncomingMessage, ServerResponse } from "node:http";

// The module gets the request without its body or with a re-serialized one, so the framing headers no longer hold.
const DROPPED_HEADERS = new Set(["content-length", "transfer-encoding", "connection", "host"]);

const fetchHeaders = (incoming: IncomingHttpHeaders): Headers => {
	const headers = new Headers();
	for (const [name, value] of Object.entries(incoming)) {
		if (value === undefined || DROPPED_HEADERS.has(name)) continue;
		headers.set(name, Array.isArray(value) ? value.join(", ") : value);
	}
	return headers;
};

const clientGoneSignal = (res: ServerResponse): AbortSignal => {
	const abort = new AbortController();
	res.once("close", () => {
		if (!res.writableFinished) abort.abort();
	});
	return abort.signal;
};

const writable = (res: ServerResponse, signal: AbortSignal) =>
	new Promise<void>((resolve) => {
		const done = () => {
			res.off("drain", done);
			signal.removeEventListener("abort", done);
			resolve();
		};
		res.on("drain", done);
		signal.addEventListener("abort", done);
	});

const pipeBody = async (body: ReadableStream<Uint8Array>, res: ServerResponse, signal: AbortSignal) => {
	const reader = body.getReader();
	const cancel = () => reader.cancel().catch(() => undefined);
	if (signal.aborted) {
		await cancel();
		return;
	}
	signal.addEventListener("abort", cancel, { once: true });
	try {
		for (;;) {
			const { done, value } = await reader.read();
			if (done) break;
			if (!res.write(value)) await writable(res, signal);
		}
		if (!signal.aborted) res.end();
	} catch {
		await cancel();
		if (!res.writableEnded) res.destroy();
	} finally {
		signal.removeEventListener("abort", cancel);
	}
};

const sendFetchResponse = async (
	res: ServerResponse,
	response: Response,
	method: string,
	signal: AbortSignal,
): Promise<void> => {
	res.statusCode = response.status;
	response.headers.forEach((value, name) => {
		res.setHeader(name, value);
	});
	if (!response.body || method === "HEAD") {
		await response.body?.cancel();
		res.end();
		return;
	}
	await pipeBody(response.body, res, signal);
};

export const answerNodeRequest = async (
	req: IncomingMessage,
	res: ServerResponse,
	url: string,
	handle: (request: Request) => Promise<Response>,
	body?: string | Buffer,
): Promise<void> => {
	const signal = clientGoneSignal(res);
	const method = req.method ?? "GET";

	let request: Request;
	try {
		request = new Request(url, { method, headers: fetchHeaders(req.headers), body, signal });
	} catch {
		res.statusCode = 400;
		res.end();
		return;
	}

	await sendFetchResponse(res, await handle(request), method, signal);
};
