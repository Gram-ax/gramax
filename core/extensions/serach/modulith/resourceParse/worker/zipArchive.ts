const END_OF_CENTRAL_DIRECTORY = 0x06054b50;
const CENTRAL_DIRECTORY_ENTRY = 0x02014b50;
const LOCAL_FILE_HEADER = 0x04034b50;
const ZIP64_MARKER = 0xffffffff;
const STORED = 0;
const DEFLATED = 8;
// Deflate cannot expand data more than 1032 times; an entry that declares more is corrupted or crafted.
const MAX_DEFLATE_RATIO = 1032;

export type ZipEntry = {
	name: string;
	method: number;
	compressedSize: number;
	size: number;
	localHeaderOffset: number;
};

export type InflateRaw = (data: Uint8Array, size: number) => Uint8Array;

export function listZipEntries(data: Uint8Array): ZipEntry[] | undefined {
	const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
	const end = findEndOfCentralDirectory(view);
	if (end === undefined) return undefined;

	const count = view.getUint16(end + 10, true);
	let offset = view.getUint32(end + 16, true);
	const entries: ZipEntry[] = [];
	const decoder = new TextDecoder();

	for (let i = 0; i < count; i++) {
		if (offset + 46 > view.byteLength || view.getUint32(offset, true) !== CENTRAL_DIRECTORY_ENTRY) return undefined;
		const nameLength = view.getUint16(offset + 28, true);
		const size = view.getUint32(offset + 24, true);
		entries.push({
			name: decoder.decode(data.subarray(offset + 46, offset + 46 + nameLength)),
			method: view.getUint16(offset + 10, true),
			compressedSize: view.getUint32(offset + 20, true),
			size: size === ZIP64_MARKER ? Number.POSITIVE_INFINITY : size,
			localHeaderOffset: view.getUint32(offset + 42, true),
		});
		offset += 46 + nameLength + view.getUint16(offset + 30, true) + view.getUint16(offset + 32, true);
	}

	return entries;
}

export function readZipEntry(data: Uint8Array, entry: ZipEntry, inflateRaw: InflateRaw): Uint8Array | undefined {
	const packed = packedZipEntry(data, entry);
	if (!packed) return undefined;
	return packed.deflated ? inflateRaw(packed.bytes, entry.size) : packed.bytes;
}

/** The entry's bytes as stored, and whether they are deflated; `undefined` for an entry that cannot be unpacked. */
export function packedZipEntry(
	data: Uint8Array,
	entry: ZipEntry,
): { bytes: Uint8Array; deflated: boolean } | undefined {
	if (!Number.isFinite(entry.size)) return undefined;
	const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
	const header = entry.localHeaderOffset;
	if (header + 30 > view.byteLength || view.getUint32(header, true) !== LOCAL_FILE_HEADER) return undefined;

	const start = header + 30 + view.getUint16(header + 26, true) + view.getUint16(header + 28, true);
	const bytes = data.subarray(start, start + entry.compressedSize);
	if (entry.method === STORED) return { bytes, deflated: false };
	if (entry.method === DEFLATED && entry.size <= entry.compressedSize * MAX_DEFLATE_RATIO)
		return { bytes, deflated: true };
	return undefined;
}

function findEndOfCentralDirectory(view: DataView): number | undefined {
	const last = view.byteLength - 22;
	const first = Math.max(0, last - 0xffff);
	for (let offset = last; offset >= first; offset--) {
		if (view.getUint32(offset, true) === END_OF_CENTRAL_DIRECTORY) return offset;
	}
	return undefined;
}
