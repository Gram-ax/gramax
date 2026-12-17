/**
 * @jest-environment node
 */
import { invoke } from "@tauri-apps/api/core";
import { httpFetch } from "../commands";

jest.mock("@tauri-apps/api/core", () => ({ ...jest.requireActual("@tauri-apps/api/core"), invoke: jest.fn() }));

// The real `@tauri-apps/plugin-http` runs on top of a fake Rust side. Like the plugin's Rust commands, the fake
// frees the request resource once the response arrives and the body resource once the body is read, and a cancel
// for a freed resource fails with "The resource id … is invalid". The plugin fires its cancels with `void`, so in
// the app every such failure is an unhandled rejection.

const url = "https://example.com/image.png";
const requestRid = 1;
const bodyRid = 2;

let live: Set<number>;
let chunks: number[][];
let invalidCancels: string[];
let timeout: AbortController;

const rust = (cmd: string, args: { rid?: number }) => {
	switch (cmd) {
		case "plugin:http|fetch":
			live.add(requestRid);
			return requestRid;
		case "plugin:http|fetch_send":
			live.delete(requestRid);
			live.add(bodyRid);
			return { status: 200, statusText: "OK", url, headers: [["content-type", "image/png"]], rid: bodyRid };
		case "plugin:http|fetch_read_body": {
			const chunk = chunks.shift() ?? [1];
			if (chunk.at(-1) === 1) live.delete(bodyRid);
			return chunk;
		}
		case "plugin:http|fetch_cancel":
		case "plugin:http|fetch_cancel_body":
			if (!live.has(args.rid)) {
				invalidCancels.push(`${cmd}: The resource id ${args.rid} is invalid.`);
				throw new Error(`The resource id ${args.rid} is invalid.`);
			}
			live.delete(args.rid);
			return null;
		default:
			throw new Error(`unexpected command ${cmd}`);
	}
};

beforeEach(() => {
	live = new Set();
	chunks = [[10, 20, 30, 0], [1]];
	invalidCancels = [];
	timeout = new AbortController();
	Object.defineProperty(AbortSignal, "timeout", { value: jest.fn(() => timeout.signal), configurable: true });
	jest.mocked(invoke).mockImplementation((cmd: string, args: { rid?: number }) => {
		const result = Promise.resolve().then(() => rust(cmd, args));
		// the assertions read `invalidCancels`; keep the test runner free of the rejections the app does not handle
		result.catch(() => {});
		return result as Promise<never>;
	});
});

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("httpFetch after the request has finished", () => {
	test("the timeout firing after the body was read cancels nothing", async () => {
		const response = await httpFetch(url);
		expect(Array.from(new Uint8Array(await response.arrayBuffer()))).toEqual([10, 20, 30]);

		timeout.abort("timed out");
		await flush();

		expect(invalidCancels).toEqual([]);
	});

	test("the caller aborting after the body was read cancels nothing", async () => {
		const request = new AbortController();
		const response = await httpFetch(url, { signal: request.signal });
		await response.arrayBuffer();

		request.abort("unmounted");
		await flush();

		expect(invalidCancels).toEqual([]);
	});

	test("the timeout firing while the body is read still aborts the read", async () => {
		chunks = [[10, 0], [20, 0], [1]];
		const response = await httpFetch(url);
		const reader = response.body.getReader();
		expect(Array.from((await reader.read()).value)).toEqual([10]);

		timeout.abort("timed out");

		await expect(reader.read()).rejects.toBe("timed out");
		await flush();
		expect(invalidCancels).toEqual([]);
		expect(live.has(bodyRid)).toBe(false);
	});

	test("the response keeps its url and headers", async () => {
		const response = await httpFetch(url);

		expect(response.status).toBe(200);
		expect(response.url).toBe(url);
		expect(response.headers.get("content-type")).toBe("image/png");
		expect(response.clone().url).toBe(url);
	});
});
