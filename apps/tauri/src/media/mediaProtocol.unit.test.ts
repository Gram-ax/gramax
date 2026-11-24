/** @jest-environment node */
import { addEvent } from "@ext/loggers/opentelemetry";
import { invoke } from "@tauri-apps/api/core";
import { serveMediaProtocol } from "./mediaProtocol";

type PlayerRequest = { id: number; method: string; url: string; headers: [string, string][] };
type Answer = { id: number; status: number; headers: [string, string][]; body: number[] };

const channels: { onmessage: (request: PlayerRequest) => void }[] = [];

jest.mock("@tauri-apps/api/core", () => ({
	Channel: class {
		onmessage: (request: PlayerRequest) => void;
		constructor() {
			channels.push(this);
		}
	},
	convertFileSrc: jest.fn(),
	invoke: jest.fn(),
}));

jest.mock("@ext/loggers/opentelemetry", () => ({
	...jest.requireActual("@ext/loggers/opentelemetry"),
	addEvent: jest.fn(),
}));

const REQUEST: PlayerRequest = {
	id: 7,
	method: "GET",
	url: "gx-media://localhost/v/abc.def",
	headers: [["range", "bytes=0-2"]],
};

/** What Rust was handed for the player, in order; `refusal` names why Rust refuses the nth `media_respond`, if it does. */
const serve = async (
	handle: (request: Request) => Promise<Response>,
	refusal: (nth: number) => string | undefined = () => undefined,
) => {
	const answers: Answer[] = [];
	jest.mocked(invoke).mockImplementation(async (command, body, options) => {
		if (!command.endsWith("media_respond")) return;
		const head = JSON.parse(decodeURIComponent(new Headers(options.headers).get("x-media-response")));
		answers.push({ ...head, body: Array.from(body as Uint8Array) });
		const refused = refusal(answers.length);
		if (refused) throw refused;
	});
	await serveMediaProtocol(handle);
	channels.at(-1).onmessage(REQUEST);
	await new Promise((resolve) => setTimeout(resolve, 0));
	return answers;
};

beforeEach(() => jest.mocked(addEvent).mockClear());

describe("the gx-media:// answer path", () => {
	test("hands Rust the status, headers and body the module answered with", async () => {
		const seen: Request[] = [];
		const answers = await serve(async (request) => {
			seen.push(request);
			return new Response(Uint8Array.of(1, 2, 3), {
				status: 206,
				headers: { "content-range": "bytes 0-2/10" },
			});
		});

		expect(seen[0].url).toBe(REQUEST.url);
		expect(seen[0].headers.get("range")).toBe("bytes=0-2");
		expect(answers).toEqual([
			{ id: 7, status: 206, headers: [["content-range", "bytes 0-2/10"]], body: [1, 2, 3] },
		]);
		expect(addEvent).not.toHaveBeenCalled();
	});

	test("a module that throws leaves the player with 502 and a record of why", async () => {
		const answers = await serve(async () => {
			throw new Error("boom");
		});

		expect(answers).toEqual([{ id: 7, status: 502, headers: [], body: [] }]);
		expect(addEvent).toHaveBeenCalledWith("failed", expect.anything(), { error: "Error: boom" });
	});

	test("a body that fails mid-read leaves the player with 502", async () => {
		const broken = new ReadableStream({ start: (controller) => controller.error(new Error("upstream dropped")) });

		const answers = await serve(async () => new Response(broken, { status: 206 }));

		expect(answers).toEqual([{ id: 7, status: 502, headers: [], body: [] }]);
		expect(addEvent).toHaveBeenCalledWith("failed", expect.anything(), { error: "Error: upstream dropped" });
	});

	test("an answer Rust refused is followed by a bare 502, so the request does not stay pending", async () => {
		const answers = await serve(
			async () => new Response("ok", { status: 200 }),
			(nth) => (nth === 1 ? "x-media-response is missing" : undefined),
		);

		expect(answers.map(({ id, status, headers }) => ({ id, status, headers }))).toEqual([
			{ id: 7, status: 200, headers: [["content-type", "text/plain;charset=UTF-8"]] },
			{ id: 7, status: 502, headers: [] },
		]);
		expect(addEvent).toHaveBeenCalledWith("failed", expect.anything(), { error: "x-media-response is missing" });
	});

	test("a 502 Rust refused too is recorded and caught there", async () => {
		await serve(
			async () => new Response("ok", { status: 200 }),
			() => "no media request 7",
		);

		expect(addEvent).toHaveBeenCalledWith("answer-refused", expect.anything(), { error: "no media request 7" });
	});
});
