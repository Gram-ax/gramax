/** @jest-environment node */
import { gunzipSync, gzipSync } from "node:zlib";
import gzip from "./gzip";

(globalThis as unknown as { Bun: Pick<typeof Bun, "gzipSync"> }).Bun = {
	gzipSync: ((data: ArrayBuffer) => new Uint8Array(gzipSync(new Uint8Array(data)))) as typeof Bun.gzipSync,
};

const gzipRequest = new Request("https://portal.example/api/search/getIndexingProgress", {
	headers: { "Accept-Encoding": "gzip" },
});

const endlessNDJson = () => {
	const encoder = new TextEncoder();
	return new Response(
		new ReadableStream<Uint8Array>({
			pull: async (controller) => {
				await new Promise((resolve) => setTimeout(resolve, 10));
				controller.enqueue(encoder.encode(`${JSON.stringify({ type: "done" })}\n`));
			},
		}),
		{ headers: { "Content-Type": "application/x-ndjson" } },
	);
};

const withTimeout = <T>(promise: Promise<T>, ms: number) =>
	Promise.race([promise, new Promise<"timeout">((resolve) => setTimeout(() => resolve("timeout"), ms))]);

describe("DocPortal gzip", () => {
	test("passes a stream that never ends through without waiting for its end", async () => {
		const response = await withTimeout(gzip(gzipRequest, endlessNDJson()), 500);
		expect(response).not.toBe("timeout");
		if (response === "timeout") return;

		const reader = response.body.getReader();
		const chunk = await withTimeout(reader.read(), 500);
		await reader.cancel();

		expect(chunk).not.toBe("timeout");
		if (chunk === "timeout") return;
		expect(new TextDecoder().decode(chunk.value)).toBe('{"type":"done"}\n');
		expect(response.headers.get("Content-Encoding")).toBeNull();
	});

	test("compresses a plain response", async () => {
		const response = await gzip(gzipRequest, new Response("hello", { headers: { "Content-Type": "text/plain" } }));

		expect(response.headers.get("Content-Encoding")).toBe("gzip");
		expect(new TextDecoder().decode(gunzipSync(new Uint8Array(await response.arrayBuffer())))).toBe("hello");
	});
});
