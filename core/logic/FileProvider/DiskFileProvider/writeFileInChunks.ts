import { getExecutingEnvironment } from "@app/resolveModule/env";
import rustCall from "@app/resolveModule/rustcall";
import type CompressOptions from "@core/FileProvider/model/CompressOptions";
import type FileProvider from "@core/FileProvider/model/FileProvider";
import Path from "@core/FileProvider/Path/Path";
import { newWorkspacePart, WORKSPACE_PARTS } from "@core/FileProvider/workspaceParts";
import { addEvent, Level } from "@ext/loggers/opentelemetry";
import type { FsScope } from "./DFPIntermediateCommands";
import { isNotFound } from "./DFPIOError";

/** The web worker copies a write into wasm memory: one large piece needs that much contiguous heap, and the heap never shrinks. */
export const WRITE_CHUNK_BYTES = 16 * 1024 * 1024;

// A part lives for one local write; one older than this was left by a tab closed mid-write and holds its quota.
const STALE_AFTER_MS = 60 * 60 * 1000;

const isWorkspacePart = (path: string) => path.startsWith(`${WORKSPACE_PARTS}/`);

/** A compressed write goes whole: the compressor needs the entire image. */
export const isWrittenInChunks = (content: string | Uint8Array, compress?: CompressOptions): content is Uint8Array =>
	getExecutingEnvironment() === "web" &&
	!compress &&
	typeof content !== "string" &&
	content.byteLength > WRITE_CHUNK_BYTES;

export const writeFileInChunks = async (scope: FsScope, path: string, content: Uint8Array, signal?: AbortSignal) => {
	// A copy, not a view: posting a view to the worker clones its whole buffer.
	const chunk = (at: number) => new Uint8Array(content.subarray(at, at + WRITE_CHUNK_BYTES));
	const ownPart = !isWorkspacePart(path);
	const part = ownPart ? newWorkspacePart().value : path;
	await rustCall("fs.make_dir", { scope, path: WORKSPACE_PARTS, recursive: true });
	try {
		await rustCall("fs.write_file", { scope, path: part, content: chunk(0) });
		for (let at = WRITE_CHUNK_BYTES; at < content.byteLength; at += WRITE_CHUNK_BYTES) {
			signal?.throwIfAborted();
			await rustCall("fs.append_file", { scope, path: part, content: chunk(at) });
		}
		signal?.throwIfAborted();
		if (ownPart) await rustCall("fs.mv", { scope, from: part, to: path });
	} catch (error) {
		// A part the caller named is the caller's to remove.
		if (ownPart) await removePart(scope, part);
		throw error;
	}
};

const removePart = (scope: FsScope, part: string) =>
	rustCall("fs.rmfile", { scope, path: part }).catch((error: unknown) => {
		if (!isNotFound(error)) addEvent("part-left", Level.Internal, { part });
	});

export const sweepStaleParts = async (fp: FileProvider, now = Date.now()): Promise<void> => {
	for (const part of await fp.getItems(new Path(WORKSPACE_PARTS))) {
		if (now - Number.parseInt(part.name, 10) > STALE_AFTER_MS) await fp.delete(part.path);
	}
};
