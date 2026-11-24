/** @jest-environment node */
import type GitSourceData from "@ext/git/core/model/GitSourceData.schema";
import { addEvent, Level } from "@ext/loggers/opentelemetry";
import { editorTicketEndpoint, requestVideoTicket } from "./ticketEndpoint";

const OID = "6e35e4c2e7ab5b2b1a6f3ef4b8c7d6a5e4f3c2b1a0918273645546372819a0b1";
const OBJECT = { oid: OID, size: 1000, mime: "video/mp4" as const };
const SOURCE = { domain: "ges.example", token: "user-token", gitServerUsername: "oauth2" } as GitSourceData;
const REMOTE = { protocol: "https" as const, host: "ges.example", repo: "gx/test/docs" };

jest.mock("@ext/loggers/opentelemetry", () => ({
	...jest.requireActual("@ext/loggers/opentelemetry"),
	addEvent: jest.fn(),
}));

afterEach(() => jest.restoreAllMocks());

describe("editorTicketEndpoint", () => {
	it("asks GES for a catalog on the GES git server", () => {
		expect(editorTicketEndpoint(REMOTE, "https://GES.example/", "https://cloud.example/git-proxy")).toEqual({
			url: "https://GES.example/-/media/ticket",
			fields: { repo: "gx/test/docs" },
		});
	});

	it("asks the cloud git-proxy for a catalog elsewhere, naming the host", () => {
		const remote = { ...REMOTE, host: "gitlab.com" };
		expect(editorTicketEndpoint(remote, "https://ges.example", "https://cloud.example/git-proxy/")).toEqual({
			url: "https://cloud.example/git-proxy/-/media/ticket",
			fields: { host: "gitlab.com", protocol: "https", repo: "gx/test/docs" },
		});
	});

	it("has nowhere to ask when git goes to the host directly", () => {
		expect(editorTicketEndpoint({ ...REMOTE, host: "gitlab.com" }, "https://ges.example", null)).toBeNull();
	});
});

describe("requestVideoTicket", () => {
	const endpoint = {
		url: "https://cloud.example/git-proxy/-/media/ticket",
		fields: { host: "gitlab.com", repo: "a/b" },
	};
	const respond = (response: Response | Error) => {
		const fetchMock = jest.spyOn(global, "fetch");
		if (response instanceof Error) fetchMock.mockRejectedValue(response);
		else fetchMock.mockResolvedValue(response);
		return fetchMock;
	};

	it("sends the git credentials and resolves the link against the endpoint", async () => {
		const fetchMock = respond(Response.json({ url: "v/abc.def", expiresAt: 1234 }));

		expect(await requestVideoTicket(endpoint, SOURCE, OBJECT)).toEqual({
			kind: "ticket",
			url: "https://cloud.example/git-proxy/-/media/v/abc.def",
			expiresAt: 1234,
			statusUrl: "https://cloud.example/git-proxy/-/media/v/abc.def/status",
			prepareOnPlay: false,
		});
		const [url, init] = fetchMock.mock.calls[0];
		expect(url).toBe(endpoint.url);
		expect(init.headers).toMatchObject({ "x-private-token": "user-token", "x-git-username": "oauth2" });
		expect(JSON.parse(init.body as string)).toEqual({ host: "gitlab.com", repo: "a/b", ...OBJECT });
	});

	it("prepares the object on play when the git host does not answer Range", async () => {
		respond(Response.json({ url: "v/abc.def", expiresAt: 1234, hostMode: "full" }));
		expect(await requestVideoTicket(endpoint, SOURCE, OBJECT)).toMatchObject({
			kind: "ticket",
			prepareOnPlay: true,
		});
	});

	it("reports a refusal of the git host as denied", async () => {
		respond(new Response(null, { status: 403 }));
		expect(await requestVideoTicket(endpoint, SOURCE, OBJECT)).toEqual({ kind: "denied" });
	});

	it.each([
		["a failure", new Response(null, { status: 502 }), { status: 502 }],
		["a proxy without the module", new Response(null, { status: 404 }), { status: 404 }],
		["a git host the proxy cannot stream from", new Response(null, { status: 501 }), { status: 501 }],
		["an answer without a link", Response.json({ nope: true }), { error: "the answer names no link" }],
		["no answer", new Error("offline"), { error: "Error: offline" }],
	])("downloads the whole file after %s, and records why", async (_, response, reason) => {
		respond(response);
		expect(await requestVideoTicket(endpoint, SOURCE, OBJECT)).toEqual({ kind: "download" });
		expect(addEvent).toHaveBeenCalledWith("ticket-request-failed", Level.Important, {
			url: endpoint.url,
			...reason,
		});
	});
});
