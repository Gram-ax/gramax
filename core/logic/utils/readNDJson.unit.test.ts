import { type NDJsonReadStream, readNDJson } from "@core/utils/readNDJson";

const encoder = new TextEncoder();

const readerFrom = (chunks: (string | Uint8Array)[]): NDJsonReadStream => {
	const encoded = chunks.map((chunk) => (typeof chunk === "string" ? encoder.encode(chunk) : chunk));
	let index = 0;
	return {
		read: jest.fn(async () =>
			index < encoded.length
				? { value: encoded[index++], done: false as const }
				: { value: undefined, done: true as const },
		),
		cancel: jest.fn(async () => undefined),
		releaseLock: jest.fn(),
		closed: Promise.resolve(undefined),
	} as unknown as NDJsonReadStream;
};

const collect = async <T>(gen: AsyncGenerator<T>): Promise<T[]> => {
	const out: T[] = [];
	for await (const item of gen) out.push(item);
	return out;
};

describe("readNDJson", () => {
	test("parses multi-chunk NDJSON including split UTF-8 sequences and ignores blank lines", async () => {
		const utf8 = encoder.encode('{"text":"привет"}\n');
		const split = utf8.indexOf(0xd0) + 1;
		const items = await collect(
			readNDJson<{ text?: string; n?: number }>(
				readerFrom([utf8.slice(0, split), utf8.slice(split), '\n   \n{"n":1}\n{"n":2}']),
			),
		);
		expect(items).toEqual([{ text: "привет" }, { n: 1 }, { n: 2 }]);
	});

	test("yields falsy JSON values in both strict and non-strict modes", async () => {
		const payload = 'null\nfalse\n0\n""\nfalse';
		expect(await collect(readNDJson(readerFrom([payload]), undefined, false))).toEqual([null, false, 0, "", false]);
		expect(await collect(readNDJson(readerFrom([payload]), undefined, true))).toEqual([null, false, 0, "", false]);
	});

	test("skips malformed lines when non-strict and throws SyntaxError when strict", async () => {
		expect(await collect(readNDJson(readerFrom(['{"ok":1}\nnot-json\n{"ok":2}\n']), undefined, false))).toEqual([
			{ ok: 1 },
			{ ok: 2 },
		]);
		await expect(collect(readNDJson(readerFrom(['{"ok":1}\nnot-json\n']), undefined, true))).rejects.toThrow(
			SyntaxError,
		);
	});

	test("cancels reader safely without unhandled rejection when aborted", async () => {
		const reason = new Error("aborted");
		const controller = new AbortController();
		controller.abort(reason);
		const cancel = jest.fn(() => Promise.reject(new Error("cancel failed")));
		const reader = {
			read: jest.fn(),
			cancel,
		} as unknown as NDJsonReadStream;

		await expect(collect(readNDJson(reader, controller.signal, true))).rejects.toBe(reason);
		expect(cancel).toHaveBeenCalledWith(reason);
		expect(reader.read).not.toHaveBeenCalled();
	});

	test.each([true, false])(
		"throws abort reason when cancelled mid-read without parsing truncated buffer tail (strict=%s)",
		async (strict) => {
			const reason = new DOMException("Aborted", "AbortError");
			const controller = new AbortController();
			const reader = {
				read: jest
					.fn()
					.mockResolvedValueOnce({ value: encoder.encode('{"partial":'), done: false as const })
					.mockImplementationOnce(async () => {
						controller.abort(reason);
						return { value: undefined, done: true as const };
					}),
				cancel: jest.fn(async () => undefined),
				releaseLock: jest.fn(),
				closed: Promise.resolve(undefined),
			} as unknown as NDJsonReadStream;

			await expect(collect(readNDJson(reader, controller.signal, strict))).rejects.toBe(reason);
		},
	);
});
