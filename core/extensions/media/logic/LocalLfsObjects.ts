import type { LfsObjectFile } from "@ext/git/core/GitCommands/model/GitCommandsModel";
import type { MediaObjectFile, MediaObjectPull, PreparationError } from "@ext/media/stream";
import { remember } from "@ext/media/stream/remember";

export type ReadFileRange = (path: string, start: number, end: number) => Promise<Uint8Array>;

const READ_CHUNK_BYTES = 1024 * 1024;
const MAX_OBJECTS = 1000;

const fileBody = (
	read: ReadFileRange,
	path: string,
	start: number,
	end: number,
	onFailure: () => void,
): ReadableStream<Uint8Array> => {
	let position = start;
	return new ReadableStream<Uint8Array>({
		async pull(controller) {
			if (position >= end) return controller.close();
			const bytes = await read(path, position, Math.min(end, position + READ_CHUNK_BYTES) - 1).catch(
				(error: unknown) => {
					onFailure();
					throw error;
				},
			);
			if (bytes.byteLength === 0) {
				onFailure();
				throw new Error(`${path} ended at byte ${position}`);
			}
			controller.enqueue(bytes);
			position += bytes.byteLength;
		},
	});
};

export class LocalLfsObjects implements MediaObjectPull {
	private readonly _locations = new Map<string, () => Promise<LfsObjectFile | null>>();
	private readonly _files = new Map<string, LfsObjectFile>();

	constructor(private readonly _read: ReadFileRange) {}

	locate(oid: string, file: () => Promise<LfsObjectFile | null>) {
		remember(this._locations, oid, file, MAX_OBJECTS);
	}

	async get(oid: string): Promise<MediaObjectFile | null> {
		const file = this._files.get(oid);
		if (!file) return null;
		// The next request asks git again: the file may have been pruned or its catalog removed.
		const forget = () => this._files.delete(oid);
		return { size: file.size, slice: (start, end) => fileBody(this._read, file.path, start, end, forget) };
	}

	async pull(oid: string, size: number): Promise<PreparationError | null> {
		const file = await this._locations.get(oid)?.();
		if (!file) return "upstream";
		if (file.oid !== oid || file.size !== size) return "corrupt";
		remember(this._files, oid, file, MAX_OBJECTS);
		return null;
	}
}
