import { fetch as tauriFetch } from "@tauri-apps/plugin-http";
import { httpFetch } from "../commands";

jest.mock("@tauri-apps/plugin-http", () => ({ fetch: jest.fn() }));

const url = "https://example.com/image.png";

const fetchUntilAborted = (_input: unknown, init?: RequestInit) =>
	new Promise<Response>((_resolve, reject) => {
		const { signal } = init;
		if (signal.aborted) return reject(signal.reason);
		signal.addEventListener("abort", () => reject(signal.reason));
	});

let timeout: AbortController;

beforeEach(() => {
	timeout = new AbortController();
	Object.defineProperty(AbortSignal, "timeout", { value: jest.fn(() => timeout.signal), configurable: true });
	Object.defineProperty(AbortSignal, "any", { value: undefined, configurable: true });
	jest.mocked(tauriFetch).mockImplementation(fetchUntilAborted);
});

describe("httpFetch in a WebKit without AbortSignal.any, as on macOS before 14.4", () => {
	test("aborting the request signal aborts the fetch", async () => {
		const request = new AbortController();
		const response = httpFetch(url, { signal: request.signal });

		request.abort("navigated away");

		await expect(response).rejects.toBe("navigated away");
	});

	test("the timeout aborts the fetch while the request signal stays live", async () => {
		const request = new AbortController();
		const response = httpFetch(url, { signal: request.signal });

		timeout.abort("timed out");

		await expect(response).rejects.toBe("timed out");
		expect(AbortSignal.timeout).toHaveBeenCalledWith(30_000);
	});

	test("an already aborted request signal aborts the fetch", async () => {
		await expect(httpFetch(url, { signal: AbortSignal.abort("gone") })).rejects.toBe("gone");
	});
});
