import readResponseError from "./readResponseError";
import type FetchResponse from "./Types/FetchResponse";

const asResponse = (value: object) => value as unknown as FetchResponse;

describe("readResponseError", () => {
	test("takes the error an in-process fetcher carries in the body", async () => {
		const error = { message: "no such table" };

		await expect(readResponseError(asResponse({ ok: false, status: 500, body: error }))).resolves.toBe(error);
	});

	test("reads the body of a fetch response instead of returning its stream", async () => {
		const response = { ok: false, status: 500, body: {}, bodyUsed: false, json: async () => ({ message: "x" }) };

		await expect(readResponseError(asResponse(response))).resolves.toEqual({ message: "x" });
	});

	test("gives nothing when the body of a fetch response was already read", async () => {
		const response = {
			ok: false,
			status: 403,
			body: {},
			bodyUsed: true,
			json: async () => {
				throw new TypeError("Failed to execute 'json' on 'Response': body stream already read");
			},
		};

		await expect(readResponseError(asResponse(response))).resolves.toBeUndefined();
	});
});
