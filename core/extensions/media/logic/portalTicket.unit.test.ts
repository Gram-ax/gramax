/** @jest-environment node */
import type GitSourceData from "@ext/git/core/model/GitSourceData.schema";
import { createMediaStream, type MediaStream } from "@ext/media/stream";
import { issuePortalTicket } from "./portalTicket";

const OID = "6e35e4c2e7ab5b2b1a6f3ef4b8c7d6a5e4f3c2b1a0918273645546372819a0b1";
const OBJECT = { oid: OID, size: 1000, mime: "video/mp4" as const };
const SOURCE = { domain: "ges.example", token: "user-token", gitServerUsername: "oauth2" } as GitSourceData;
const REMOTE = { protocol: "https" as const, host: "ges.example", repo: "gx/test/docs" };

jest.mock("@ext/loggers/opentelemetry", () => ({
	...jest.requireActual("@ext/loggers/opentelemetry"),
	addEvent: jest.fn(),
}));

afterEach(() => jest.restoreAllMocks());

describe("issuePortalTicket", () => {
	const issue = (media: MediaStream, source: GitSourceData | null, mediaPath: string, reader?: string) =>
		issuePortalTicket({ media, remote: REMOTE, source, object: OBJECT, mediaPath, reader });

	const media = (result: Awaited<ReturnType<MediaStream["issue"]>>) =>
		({ issue: jest.fn(async () => result) }) as unknown as MediaStream & { issue: jest.Mock };

	it("issues a ticket with the portal's token and links it under the portal's base path", async () => {
		const portal = media({ kind: "issued", ticket: "abc.def", expiresAt: 99 });
		expect(await issue(portal, SOURCE, "/docs/-/media")).toEqual({
			kind: "ticket",
			url: "/docs/-/media/v/abc.def",
			expiresAt: 99,
			statusUrl: "/docs/-/media/v/abc.def/status",
			prepareOnPlay: false,
		});
		expect(portal.issue).toHaveBeenCalledWith(
			{
				remote: {
					batchUrl: "https://ges.example/gx/test/docs.git/info/lfs/objects/batch",
					headers: {
						Authorization: `Basic ${btoa("oauth2:user-token")}`,
						"x-private-token": "user-token",
						"x-git-username": "oauth2",
					},
				},
			},
			OBJECT,
		);
	});

	it.each([
		["no source", null],
		["a source without a token", { ...SOURCE, token: "" }],
	])("reads LFS anonymously for a portal with %s", async (_, source) => {
		const portal = media({ kind: "issued", ticket: "abc.def", expiresAt: 99 });
		expect(await issue(portal, source, "/-/media")).toMatchObject({
			kind: "ticket",
			url: "/-/media/v/abc.def",
		});
		expect(portal.issue).toHaveBeenCalledWith(
			{
				remote: {
					batchUrl: "https://ges.example/gx/test/docs.git/info/lfs/objects/batch",
					headers: { "x-git-username": source?.gitServerUsername ?? "git" },
				},
			},
			OBJECT,
		);
	});

	describe("without a token, against the git host", () => {
		const batchAnswering = (status: number) =>
			createMediaStream({
				host: {},
				config: {
					ticketTtlSeconds: 600,
					windowBytes: 100,
					windowCacheBytes: 1000,
					streamsPerTicket: 4,
					streamsPerClient: 8,
					trustedProxyHops: 0,
					cacheMaxBytes: 1000,
					maxDownloads: 1,
				},
				fetch: async (input, init) => {
					const request = new Request(input, init);
					if (request.headers.has("authorization")) return new Response(null, { status: 500 });
					if (status !== 200) return new Response(null, { status });
					if (request.url.endsWith("/info/lfs/objects/batch"))
						return Response.json({
							objects: [{ ...OBJECT, actions: { download: { href: "https://ges.example/lfs/obj" } } }],
						});
					return new Response(new Uint8Array(1), {
						status: 206,
						headers: { "Content-Range": `bytes 0-0/${OBJECT.size}` },
					});
				},
			});

		it("streams a video of a public repository", async () => {
			expect(await issue(await batchAnswering(200), null, "/-/media")).toMatchObject({
				kind: "ticket",
			});
		});

		it.each([401, 403, 404])(
			"leaves the file to the portal's git when the host answers the batch with %i",
			async (status) => {
				expect(await issue(await batchAnswering(status), null, "/-/media")).toBeNull();
			},
		);

		it("is unavailable when the host fails the batch", async () => {
			expect(await issue(await batchAnswering(500), null, "/-/media")).toEqual({
				kind: "unavailable",
			});
		});
	});
});
