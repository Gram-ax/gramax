/** @jest-environment node */
import { downloadHeaders, fetchFollowingRedirects, requestLfsDownload } from "./lfs";

const OID = "cd401ff6f0b07b69f6147ff8cc1b63ca5969caac3a0107b77c848d339dbfc850";

describe("LFS requests of the media module", () => {
	it("introduce themselves as the app's LFS client, not as git, which GitHub refuses the batch", async () => {
		const agents: (string | null)[] = [];
		const fetch = async (input: string | URL | Request, init?: RequestInit) => {
			agents.push(new Request(input, init).headers.get("user-agent"));
			return Response.json({ objects: [{ oid: OID, actions: { download: { href: "https://lfs.example/o" } } }] });
		};

		const result = await requestLfsDownload(
			{ batchUrl: "https://github.com/a/b.git/info/lfs/objects/batch", headers: {} },
			{ oid: OID, size: 3202271 },
			{ fetch, now: 0, trustsHost: true },
		);
		if (result.kind !== "found") throw new Error(`batch failed: ${result.reason}`);
		agents.push(downloadHeaders(result.action, "bytes=0-0")["User-Agent"]);

		expect(agents).toEqual(["gx-lfs/0.0.0", "gx-lfs/0.0.0"]);
	});

	it("stop reading a batch answer that is longer than any answer for one object", async () => {
		let sent = 0;
		let cancelled = false;
		const endless = new ReadableStream<Uint8Array>({
			pull(controller) {
				sent += 16 * 1024;
				controller.enqueue(new Uint8Array(16 * 1024).fill(0x20));
			},
			cancel() {
				cancelled = true;
			},
		});

		const result = await requestLfsDownload(
			{ batchUrl: "https://git.example/a/b.git/info/lfs/objects/batch", headers: {} },
			{ oid: OID, size: 1 },
			{ fetch: async () => new Response(endless), now: 0, trustsHost: true },
		);

		expect(result).toEqual({ kind: "failed", reason: "invalid-response" });
		expect(cancelled).toBe(true);
		expect(sent).toBeLessThan(1024 * 1024);
	});

	it.each(["file:///proc/self/environ", "data:text/plain,hi"])(
		"never ask fetch for %s, which Bun would read for a git host that names it as the download",
		async (href) => {
			const fetch = jest.fn(async () => new Response("secret"));

			await expect(fetchFollowingRedirects(href, {}, new AbortController().signal, fetch)).rejects.toThrow(
				`request to ${new URL(href).protocol}`,
			);
			expect(fetch).not.toHaveBeenCalled();
		},
	);
});
