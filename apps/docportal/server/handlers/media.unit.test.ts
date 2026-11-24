/** @jest-environment node */
import media from "./media";

const ask = async (remoteAddress: string, forwardedFor?: string) => {
	const handle = jest.fn(
		async (_request: Request, _path: string, _client: string | null) => new Response(null, { status: 206 }),
	);
	const request = new Request("https://portal.example/-/media/v/a.b", {
		headers: forwardedFor ? { "x-forwarded-for": forwardedFor } : {},
	});
	await media({
		path: new URL(request.url),
		req: { bunReq: request, remoteAddress },
		app: { portalMedia: { handle } },
	} as never);
	return handle.mock.calls[0];
};

describe("docportal media route", () => {
	it("hands the module the socket address, which picks the trusted hop of X-Forwarded-For itself", async () => {
		const [request, path, peer] = await ask("10.0.0.1", "6.6.6.6");
		expect([path, peer]).toEqual(["v/a.b", "10.0.0.1"]);
		expect(request.headers.get("x-forwarded-for")).toBe("6.6.6.6");
	});
});
