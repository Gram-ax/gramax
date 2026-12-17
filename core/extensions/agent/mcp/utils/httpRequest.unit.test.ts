/**
 * @jest-environment node
 */

import { agentConfig } from "../../core/agentConfig";
import { HttpRequest } from "./httpRequest";

const URL = "https://files.example.com/disk.iso";

const mockFetch = (response: Response) => {
	jest.spyOn(global, "fetch").mockResolvedValue(response);
};

describe("HttpRequest download limit", () => {
	const originalMaxDownloadMb = agentConfig.maxDownloadMb;

	afterEach(() => {
		jest.restoreAllMocks();
		agentConfig.maxDownloadMb = originalMaxDownloadMb;
	});

	test("refuses a response whose declared size exceeds the limit", async () => {
		const response = new Response(new Uint8Array(1), {
			headers: { "content-type": "application/octet-stream", "content-length": String(101 * 1024 * 1024) },
		});
		const arrayBuffer = jest.spyOn(response, "arrayBuffer");
		mockFetch(response);
		await expect(HttpRequest.request({ url: URL })).rejects.toThrow("Response exceeds 100 MB");
		expect(arrayBuffer).not.toHaveBeenCalled();
	});

	test("refuses a response that exceeds the limit without declaring its size", async () => {
		agentConfig.maxDownloadMb = 1;
		mockFetch(
			new Response(new Uint8Array(1024 * 1024 + 1), { headers: { "content-type": "application/octet-stream" } }),
		);
		await expect(HttpRequest.request({ url: URL })).rejects.toThrow("Response exceeds 1 MB");
	});

	test("stops reading an undeclared stream as soon as it exceeds the limit", async () => {
		agentConfig.maxDownloadMb = 1;
		let pulled = 0;
		const endless = new ReadableStream<Uint8Array>({
			pull(controller) {
				pulled++;
				controller.enqueue(new Uint8Array(512 * 1024));
			},
		});
		mockFetch(new Response(endless, { headers: { "content-type": "application/octet-stream" } }));
		await expect(HttpRequest.request({ url: URL })).rejects.toThrow("Response exceeds 1 MB");
		expect(pulled).toBeLessThanOrEqual(4);
	});

	test("reads a response whose declared size is not a number", async () => {
		mockFetch(
			new Response(new Uint8Array([1]), {
				headers: { "content-type": "application/octet-stream", "content-length": "unknown" },
			}),
		);
		expect((await HttpRequest.request({ url: URL })).bytes).toEqual(new Uint8Array([1]));
	});

	test("returns a response within the limit", async () => {
		mockFetch(new Response(new Uint8Array([1, 2, 3]), { headers: { "content-type": "application/octet-stream" } }));
		const result = await HttpRequest.request({ url: URL });
		expect(result.bytes).toEqual(new Uint8Array([1, 2, 3]));
	});
});

const respond = (body: string, headers: Record<string, string>, status = 200) =>
	jest.spyOn(global, "fetch").mockResolvedValue(new Response(body, { status, headers }));

describe("HttpRequest.request", () => {
	afterEach(() => jest.restoreAllMocks());

	test("reads a response from the site root", async () => {
		respond('{"ip":"1.2.3.4"}', { "content-type": "application/json" });

		const result = await HttpRequest.request({ url: "https://api.ipify.org?format=json" });

		expect(result.body).toBe('{"ip":"1.2.3.4"}');
		expect(result.filename).toBe("download.bin");
	});

	test("reads a response from a url whose path ends with a slash", async () => {
		respond("<multistatus/>", { "content-type": "application/xml" }, 207);

		const result = await HttpRequest.request({ url: "https://caldav.example.com/calendars/u@example.com/" });

		expect(result.status).toBe(207);
		expect(result.body).toBe("<multistatus/>");
		expect(result.filename).toBe("download.bin");
	});

	test("names a file after the last url segment", async () => {
		respond("%PDF", { "content-type": "application/pdf" });

		const result = await HttpRequest.request({ url: "https://example.com/docs/report.pdf" });

		expect(result.filename).toBe("report.pdf");
	});

	test.each([
		["%D0%A2%D0%B0%D1%80%D0%B8%D1%84%20%D0%93%D0%91.pdf", undefined, "Тариф ГБ.pdf"],
		["folder%2Freport%2520.pdf", undefined, "folder_report%20.pdf"],
		["report.pdf", 'attachment; filename="Rates 100%.pdf"', "Rates 100%.pdf"],
	])("normalizes the downloaded filename for %s", async (segment, disposition, filename) => {
		const headers = new Headers({ "content-type": "application/pdf" });
		if (disposition) headers.set("content-disposition", disposition);
		const result = await HttpRequest.fromResponse(
			`https://example.com/docs/${segment}`,
			new Response("%PDF", { headers }),
		);
		expect(result.filename).toBe(filename);
	});

	test("sends a PROPFIND with its body and Depth header for CalDAV discovery", async () => {
		const fetchSpy = respond("<multistatus/>", { "content-type": "application/xml" }, 207);
		const body = '<D:propfind xmlns:D="DAV:"><D:prop><D:current-user-principal/></D:prop></D:propfind>';

		await HttpRequest.request({
			url: "https://caldav.icloud.com/",
			method: "propfind",
			headers: { Depth: "0" },
			body: { type: "text", data: body },
		});

		expect(fetchSpy).toHaveBeenCalledWith(
			"https://caldav.icloud.com/",
			expect.objectContaining({ method: "PROPFIND", headers: { Depth: "0" }, body }),
		);
	});
});
