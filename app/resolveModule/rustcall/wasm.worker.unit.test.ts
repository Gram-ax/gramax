import { callRust } from "./wasm.worker";

const memory = new ArrayBuffer(1024);
let nextPtr = 0;
const writeFile = jest.fn(async (..._ptr: number[]) => 0);

Object.assign(self, {
	wasm: {
		wasmMemory: { buffer: memory },
		// biome-ignore lint/style/useNamingConvention: wasm export name
		_ralloc: async (len: number) => {
			const ptr = nextPtr;
			nextPtr += len;
			return ptr;
		},
		// biome-ignore lint/style/useNamingConvention: wasm export name
		_write_file: writeFile,
	},
});

const readWriteFileArgs = () => {
	const [len, ptr] = writeFile.mock.calls[0];
	const args = JSON.parse(new TextDecoder().decode(new Uint8Array(memory, ptr, len)));
	return new Uint8Array(memory, args.contentPtr, args.contentLen);
};

describe("wasm.worker write_file", () => {
	beforeEach(() => {
		nextPtr = 0;
		writeFile.mockClear();
	});

	test("кодирует строку в UTF-8 вместе с кириллицей, суррогатными парами и BOM", async () => {
		const content = "﻿Привет, мир! 😀 𝄞 — ё";

		await callRust("fs", "write_file", { scope: null, path: "1.txt", content });

		expect(Buffer.from(readWriteFileArgs())).toEqual(Buffer.from(content));
	});

	test("передаёт байты как есть", async () => {
		const content = new Uint8Array([0xff, 0x00, 0xd0, 0x9f]);

		await callRust("fs", "write_file", { scope: null, path: "1.bin", content });

		expect(Array.from(readWriteFileArgs())).toEqual([0xff, 0x00, 0xd0, 0x9f]);
	});
});
