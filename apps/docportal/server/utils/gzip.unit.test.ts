/** @jest-environment node */
import gzip from "./gzip";

const acceptingGzip = () => new Request("http://portal/api", { headers: { "Accept-Encoding": "gzip, br" } });

describe("gzip", () => {
	test("hands a stream over as it is: compressing would wait for a body that has no end", async () => {
		const endless = new ReadableStream<Uint8Array>({ pull: () => new Promise(() => {}) });
		const stream = new Response(endless, { headers: { "Content-Type": "application/x-ndjson" } });

		expect(await gzip(acceptingGzip(), stream)).toBe(stream);
	});

	test("hands a video and a file served by ranges over as they are", async () => {
		const video = new Response("bytes", { headers: { "Content-Type": "video/mp4" } });
		const ranged = new Response("bytes", {
			headers: { "Content-Type": "application/pdf", "Accept-Ranges": "bytes" },
		});

		expect(await gzip(acceptingGzip(), video)).toBe(video);
		expect(await gzip(acceptingGzip(), ranged)).toBe(ranged);
	});

	test.each([204, 304])(
		"gives a %i no body: a compressed empty one would break the client's parse",
		async (status) => {
			const empty = new Response(null, { status });

			expect(await gzip(acceptingGzip(), empty)).toBe(empty);
		},
	);

	test("leaves the response alone for a client that does not take gzip", async () => {
		const response = new Response("{}", { headers: { "Content-Type": "application/json" } });

		expect(await gzip(new Request("http://portal/api"), response)).toBe(response);
	});
});
