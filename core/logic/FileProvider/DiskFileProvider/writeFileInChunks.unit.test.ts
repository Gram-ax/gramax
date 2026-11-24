import { getExecutingEnvironment } from "@app/resolveModule/env";
import rustCall from "@app/resolveModule/rustcall";
import type FileProvider from "@core/FileProvider/model/FileProvider";
import Path from "@core/FileProvider/Path/Path";
import { newWorkspacePart } from "@core/FileProvider/workspaceParts";
import { RustFs } from "./DFPIntermediateCommands";
import { sweepStaleParts, WRITE_CHUNK_BYTES } from "./writeFileInChunks";

jest.mock("@app/resolveModule/env", () => ({
	...jest.requireActual("@app/resolveModule/env"),
	getExecutingEnvironment: jest.fn(() => "web"),
}));
// biome-ignore lint/style/useNamingConvention: the marker jest needs to hand back an ES-module mock
jest.mock("@app/resolveModule/rustcall", () => ({ __esModule: true, default: jest.fn() }));

type Call = { command: string; path?: string; from?: string; to?: string; content?: Uint8Array; compress?: unknown };

const PART = /^\.workspace\/parts\/\d+-[a-z0-9]+$/;
const scope = { kind: "disk", root: "/mnt/default" };

/** Records every call the write sends to the storage; `fail` picks the calls that end in an error. */
const storage = (fail: (call: Call) => boolean = () => false) => {
	const calls: Call[] = [];
	jest.mocked(rustCall).mockImplementation(async (command: string, args: Omit<Call, "command">) => {
		const call = { command: command.replace("fs.", ""), ...args };
		calls.push(call);
		if (fail(call)) throw new Error(`${call.command} failed`);
		return undefined as never;
	});
	return calls;
};

const write = (content: Buffer, signal?: AbortSignal, compress?: never) =>
	RustFs.disk("/mnt/default").writeFile("editor/clip.mp4", content, compress, signal);

const commands = (calls: Call[]) => calls.map((call) => call.command);

afterEach(() => jest.mocked(getExecutingEnvironment).mockReturnValue("web"));

describe("a write in the web editor", () => {
	test("larger than one chunk goes to a part outside the catalogs in whole own buffers, then to its path", async () => {
		const calls = storage();
		const content = Buffer.alloc(WRITE_CHUNK_BYTES * 2 + 5);
		for (let i = 0; i < content.length; i += 4096) content[i] = (i / 4096) % 251;

		await write(content);

		expect(commands(calls)).toEqual(["make_dir", "write_file", "append_file", "append_file", "mv"]);
		const pieces = calls.slice(1, 4);
		const part = pieces[0].path;
		expect(part).toMatch(PART);
		for (const piece of pieces) {
			expect(piece.path).toBe(part);
			// The worker gets a structured clone of the whole buffer behind a view, so each chunk owns its buffer.
			expect(piece.content.buffer.byteLength).toBe(piece.content.byteLength);
		}
		expect(pieces.map((piece) => piece.content.byteLength)).toEqual([WRITE_CHUNK_BYTES, WRITE_CHUNK_BYTES, 5]);
		expect(Buffer.concat(pieces.map((piece) => piece.content)).equals(content)).toBe(true);
		expect(calls[4]).toMatchObject({ scope, from: part, to: "editor/clip.mp4" });
	});

	test("into a part of its own is written there in chunks, with no other part and no move", async () => {
		const calls = storage();
		const part = newWorkspacePart().value;

		await RustFs.disk("/mnt/default").writeFile(part, Buffer.alloc(WRITE_CHUNK_BYTES + 5));

		expect(commands(calls)).toEqual(["make_dir", "write_file", "append_file"]);
		expect(calls.slice(1).map((call) => call.path)).toEqual([part, part]);
	});

	test("that is compressed goes whole: the compressor needs the entire image", async () => {
		const calls = storage();
		const compress = { target: "webp" } as never;

		await write(Buffer.alloc(WRITE_CHUNK_BYTES + 1), undefined, compress);

		expect(commands(calls)).toEqual(["write_file"]);
		expect(calls[0].compress).toBe(compress);
	});

	test("stops at a failed piece, removes the part and fails with the piece's error", async () => {
		const calls = storage((call) => call.command === "append_file");

		await expect(write(Buffer.alloc(WRITE_CHUNK_BYTES * 3))).rejects.toThrow("append_file failed");

		expect(commands(calls)).toEqual(["make_dir", "write_file", "append_file", "rmfile"]);
		expect(calls[3].path).toBe(calls[1].path);
	});

	test("aborted after its last piece is not moved into place", async () => {
		const upload = new AbortController();
		const calls = storage((call) => {
			if (call.command === "append_file") upload.abort();
			return false;
		});

		await expect(write(Buffer.alloc(WRITE_CHUNK_BYTES * 2), upload.signal)).rejects.toMatchObject({
			name: "AbortError",
		});

		expect(commands(calls)).toEqual(["make_dir", "write_file", "append_file", "rmfile"]);
	});

	test("already aborted writes nothing", async () => {
		const calls = storage();
		const upload = new AbortController();
		upload.abort();

		await expect(write(Buffer.alloc(16), upload.signal)).rejects.toMatchObject({ name: "AbortError" });

		expect(calls).toEqual([]);
	});
});

test("the sweep removes the parts an hour old and keeps the ones still being written", async () => {
	const now = 1_800_000_000_000;
	const names = [`${now - 61 * 60 * 1000}-stale`, `${now - 60_000}-fresh`];
	const removed: string[] = [];
	const fp = {
		getItems: async (dir: Path) => names.map((name) => ({ name, path: dir.join(new Path(name)) })),
		delete: async (path: Path) => void removed.push(path.value),
	} as unknown as FileProvider;

	await sweepStaleParts(fp, now);

	expect(removed).toEqual([`.workspace/parts/${names[0]}`]);
});
