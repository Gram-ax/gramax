// services/ keeps a sibling reader with raw header passthrough for the server, since it is built without core/.
const TAR_BLOCK_BYTES = 512;

type TarEntryType = "file" | "directory" | "other";

interface TarEntry {
	/** As the archive names it: the pax `path` record when there is one, the ustar name otherwise. */
	path: string;
	type: TarEntryType;
	size: number;
}

const tarPaddingBytes = (size: number) => (TAR_BLOCK_BYTES - (size % TAR_BLOCK_BYTES)) % TAR_BLOCK_BYTES;

const decoder = new TextDecoder();

const readString = (block: Uint8Array, offset: number, length: number): string => {
	const field = block.subarray(offset, offset + length);
	const end = field.indexOf(0);
	return decoder.decode(end === -1 ? field : field.subarray(0, end));
};

const readSize = (block: Uint8Array): number => {
	const size = Number.parseInt(readString(block, 124, 12).trim() || "0", 8);
	if (!Number.isSafeInteger(size)) throw new Error(`Unreadable tar entry size: ${readString(block, 124, 12)}`);
	return size;
};

const readUstarPath = (block: Uint8Array): string => {
	const name = readString(block, 0, 100);
	const prefix = readString(block, 257, 6) === "ustar" ? readString(block, 345, 155) : "";
	return prefix ? `${prefix}/${name}` : name;
};

const readType = (flag: string): TarEntryType => {
	if (flag === "0" || flag === "\0" || flag === "7") return "file";
	if (flag === "5") return "directory";
	return "other";
};

/** The `path` of pax records `<length> <key>=<value>\n`, where the length counts bytes. */
const readPaxPath = (records: Uint8Array): string | null => {
	let path: string | null = null;
	for (let at = 0; at < records.length; ) {
		const space = records.indexOf(0x20, at);
		const length = Number.parseInt(decoder.decode(records.subarray(at, space)), 10);
		if (space === -1 || !(length > 0)) throw new Error("Unreadable pax record");
		const record = decoder.decode(records.subarray(space + 1, at + length - 1));
		const separator = record.indexOf("=");
		if (record.slice(0, separator) === "path") path = record.slice(separator + 1);
		at += length;
	}
	return path;
};

const isEndBlock = (block: Uint8Array) => block.every((byte) => byte === 0);

/** Reads a tar stream entry by entry; the data of an entry is skipped unless read before the next one. */
export class TarReader {
	private readonly _chunks: ReadableStreamDefaultReader<Uint8Array>;
	private _buffered: Uint8Array = new Uint8Array(0);
	private _dataLeft = 0;
	private _paddingLeft = 0;

	constructor(stream: ReadableStream<Uint8Array>) {
		this._chunks = stream.getReader();
	}

	/** `null` at the end of the archive; a stream that stops before it is an error. */
	async next(): Promise<TarEntry | null> {
		await this._skip(this._dataLeft + this._paddingLeft);
		let paxPath: string | null = null;

		for (;;) {
			const block = await this._readExact(TAR_BLOCK_BYTES);
			if (isEndBlock(block)) return null;

			const flag = String.fromCharCode(block[156]);
			const size = readSize(block);
			if (flag === "x" || flag === "g") {
				const records = await this._readExact(size + tarPaddingBytes(size));
				// A global header speaks for the whole archive, not for the entry after it.
				if (flag === "g") continue;
				paxPath = readPaxPath(records.subarray(0, size)) ?? paxPath;
				continue;
			}

			this._dataLeft = size;
			this._paddingLeft = tarPaddingBytes(size);
			return { path: paxPath ?? readUstarPath(block), type: readType(flag), size };
		}
	}

	/** The data of the entry `next` gave last, in the pieces it arrives in. */
	async *data(): AsyncGenerator<Uint8Array> {
		while (this._dataLeft > 0) {
			const piece = await this._readSome(this._dataLeft);
			this._dataLeft -= piece.length;
			yield piece;
		}
	}

	async close(): Promise<void> {
		await this._chunks.cancel();
	}

	private async _skip(bytes: number): Promise<void> {
		for (let left = bytes; left > 0; ) left -= (await this._readSome(left)).length;
		this._dataLeft = 0;
		this._paddingLeft = 0;
	}

	private async _readExact(bytes: number): Promise<Uint8Array> {
		const pieces: Uint8Array[] = [];
		for (let left = bytes; left > 0; ) {
			const piece = await this._readSome(left);
			pieces.push(piece);
			left -= piece.length;
		}
		return concat(pieces);
	}

	private async _readSome(most: number): Promise<Uint8Array> {
		if (!this._buffered.length) {
			const { done, value } = await this._chunks.read();
			if (done) throw new Error("The tar archive ends before its end blocks");
			this._buffered = value;
		}
		const piece = this._buffered.subarray(0, most);
		this._buffered = this._buffered.subarray(piece.length);
		return piece;
	}
}

const concat = (pieces: Uint8Array[]): Uint8Array => {
	if (pieces.length === 1) return pieces[0];
	const result = new Uint8Array(pieces.reduce((total, piece) => total + piece.length, 0));
	let at = 0;
	for (const piece of pieces) {
		result.set(piece, at);
		at += piece.length;
	}
	return result;
};
