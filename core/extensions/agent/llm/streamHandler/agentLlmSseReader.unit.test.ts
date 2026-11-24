/**
 * @jest-environment node
 */

import { AgentErrorType } from "../../core/agentError";
import { readSseEventBlocks } from "./agentLlmSseReader";

const controllableStream = () => {
	let fail: (reason: Error) => void = () => {};
	const body = new ReadableStream<Uint8Array>({
		start(controller) {
			fail = (reason) => controller.error(reason);
		},
	});
	return { body, fail };
};

describe("readSseEventBlocks", () => {
	it("reports a broken connection as a network error", async () => {
		const { body, fail } = controllableStream();
		const pending = readSseEventBlocks(body).next();
		fail(new TypeError("network error"));

		await expect(pending).rejects.toMatchObject({
			errorType: AgentErrorType.NetworkError,
			message: "network error",
		});
	});

	it("rethrows the original error after the user cancelled", async () => {
		const { body, fail } = controllableStream();
		const controller = new AbortController();
		const reason = new DOMException("Aborted", "AbortError");
		const pending = readSseEventBlocks(body, { signal: controller.signal }).next();
		controller.abort();
		fail(reason);

		await expect(pending).rejects.toBe(reason);
	});
});
