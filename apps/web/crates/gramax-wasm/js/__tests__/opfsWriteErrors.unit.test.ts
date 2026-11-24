import { readFileSync } from "node:fs";
import { join } from "node:path";
import { runInNewContext } from "node:vm";

/** emscripten's errno numbering (`src/struct_info_generated.json`). */
const errno = { EINVAL: 28, EIO: 29, ENOSPC: 51 };
const BYTES = 64;

type WriteAccess = (accessID: number, bufPtr: number, len: number, pos: number) => number;

/** Loads the js library the way emcc does, with one access handle whose `write` is `write`. */
const writeAccessWith = (write: () => number): WriteAccess => {
	const source = readFileSync(join(__dirname, "../opfs-write-errors.js"), "utf8");
	let library: Record<string, unknown> = {};
	runInNewContext(source, {
		addToLibrary: (added: Record<string, unknown>) => {
			library = added;
		},
		HEAPU8: new Uint8Array(BYTES),
		wasmfsOPFSAccessHandles: new Map([[1, { write }]]),
	});
	return library._wasmfs_opfs_write_access as WriteAccess;
};

const throwing = (name: string) => () => {
	const error = new Error(name);
	error.name = name;
	throw error;
};

describe("_wasmfs_opfs_write_access", () => {
	test("returns the count of bytes written", () => {
		expect(writeAccessWith(() => BYTES)(1, 0, BYTES, 0)).toBe(BYTES);
	});

	test("Chromium's FILE_ERROR_NO_SPACE as an unsigned count becomes ENOSPC, not EBADF", () => {
		expect(writeAccessWith(() => 4294967288)(1, 0, BYTES, 0)).toBe(-errno.ENOSPC);
	});

	test("any other error code in place of the count becomes EIO", () => {
		expect(writeAccessWith(() => 4294967295)(1, 0, BYTES, 0)).toBe(-errno.EIO);
	});

	test("a QuotaExceededError becomes ENOSPC", () => {
		expect(writeAccessWith(throwing("QuotaExceededError"))(1, 0, BYTES, 0)).toBe(-errno.ENOSPC);
	});

	test("a TypeError becomes EINVAL and anything else EIO", () => {
		expect(writeAccessWith(throwing("TypeError"))(1, 0, BYTES, 0)).toBe(-errno.EINVAL);
		expect(writeAccessWith(throwing("InvalidStateError"))(1, 0, BYTES, 0)).toBe(-errno.EIO);
	});
});
