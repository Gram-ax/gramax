/** @jest-environment node */
import { ResponseKind } from "@app/types/ResponseKind";
import DocportalApiResponse from "../logic/DocportalApiResponse";
import api from "./api";

const CONTENT = new Uint8Array(1000).map((_, i) => i % 251);

const serve = async (range?: string, result: unknown = { mime: "video/mp4", content: CONTENT }) => {
	const command = {
		// biome-ignore lint/style/useNamingConvention: matches the Command runtime shape
		_c: { path: "article/video/getFile" },
		kind: ResponseKind.byteRange,
		middlewares: [],
		params: jest.fn(() => ({})),
		do: jest.fn(async () => result),
	};
	const request = new Request("https://portal.example/api/article/video/getFile", {
		headers: range ? { Range: range } : {},
	});
	const res = new DocportalApiResponse(new Response());
	res.setHeader("Set-Cookie", "user=1");
	const context = {
		path: new URL(request.url),
		req: { bunReq: request },
		res,
		app: { contextFactory: { fromNode: jest.fn(async () => ({})) } },
		commands: { article: { video: { getFile: command } } },
	};
	return (await api(context as never)) as Response;
};

describe("docportal byte-range responses", () => {
	it("answers a range past the end with 416", async () => {
		const response = await serve("bytes=1000-");
		expect(response.status).toBe(416);
		expect(response.headers.get("Content-Range")).toBe("bytes */1000");
	});

	it("answers 503 with Retry-After for a file that cannot be served yet", async () => {
		const response = await serve(undefined, { retryAfterSeconds: 60 });
		expect(response.status).toBe(503);
		expect(response.headers.get("Retry-After")).toBe("60");
	});

	it("answers 404 when the command refused the file, or the file is gone since", async () => {
		expect((await serve(undefined, null)).status).toBe(404);
		expect((await serve("bytes=0-", { mime: "video/mp4", path: "/nonexistent/clip.mp4" })).status).toBe(404);
	});
});
