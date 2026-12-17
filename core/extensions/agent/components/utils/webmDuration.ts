const SEGMENT_ID = 0x18538067;
const INFO_ID = 0x1549a966;
const CLUSTER_ID = 0x1f43b675;
const TIMECODE_SCALE_ID = 0x2ad7b1;
const DURATION_ID = 0x4489;
const DEFAULT_TIMECODE_SCALE_NS = 1_000_000;
const SIZE_LENGTH = 8;
const DURATION_ELEMENT = [0x44, 0x89, 0x88];

type ElementHeader = { id: number; idLength: number; dataStart: number; dataEnd: number };

const vintLength = (firstByte: number): number => {
	for (let length = 1; length <= 8; length++) if (firstByte & (0x80 >> (length - 1))) return length;
	return 0;
};

const readElementHeader = (bytes: Uint8Array, offset: number): ElementHeader | null => {
	const idLength = vintLength(bytes[offset]);
	if (!idLength || idLength > 4 || offset + idLength >= bytes.length) return null;
	let id = 0;
	for (let index = 0; index < idLength; index++) id = id * 256 + bytes[offset + index];

	const sizeOffset = offset + idLength;
	const sizeLength = vintLength(bytes[sizeOffset]);
	if (!sizeLength || sizeOffset + sizeLength > bytes.length) return null;
	let size = bytes[sizeOffset] & (0xff >> sizeLength);
	let unknownSize = size === 0xff >> sizeLength;
	for (let index = 1; index < sizeLength; index++) {
		const byte = bytes[sizeOffset + index];
		size = size * 256 + byte;
		unknownSize &&= byte === 0xff;
	}

	const dataStart = sizeOffset + sizeLength;
	return { id, idLength, dataStart, dataEnd: unknownSize ? Number.POSITIVE_INFINITY : dataStart + size };
};

const findChild = (bytes: Uint8Array, start: number, end: number, id: number, stopId?: number) => {
	let offset = start;
	while (offset < Math.min(end, bytes.length)) {
		const element = readElementHeader(bytes, offset);
		if (!element || element.id === stopId) return null;
		if (element.id === id) return { offset, ...element };
		if (!Number.isFinite(element.dataEnd)) return null;
		offset = element.dataEnd;
	}
	return null;
};

const readUnsigned = (bytes: Uint8Array, start: number, end: number): number => {
	let value = 0;
	for (let index = start; index < end; index++) value = value * 256 + bytes[index];
	return value;
};

const encodeSize = (size: number): number[] => {
	const encoded = [0x01];
	for (let shift = SIZE_LENGTH - 2; shift >= 0; shift--) encoded.push(Math.floor(size / 256 ** shift) % 256);
	return encoded;
};

const encodeFloat64 = (value: number): number[] => {
	const view = new DataView(new ArrayBuffer(8));
	view.setFloat64(0, value);
	return Array.from(new Uint8Array(view.buffer));
};

export const withWebmDuration = (head: Uint8Array, durationSeconds: number): Uint8Array | null => {
	const header = readElementHeader(head, 0);
	if (!header || !Number.isFinite(header.dataEnd)) return null;
	const segment = findChild(head, header.dataEnd, head.length, SEGMENT_ID);
	if (!segment) return null;
	const info = findChild(head, segment.dataStart, segment.dataEnd, INFO_ID, CLUSTER_ID);
	if (!info || info.dataEnd > head.length) return null;
	if (findChild(head, info.dataStart, info.dataEnd, DURATION_ID)) return null;

	const scale = findChild(head, info.dataStart, info.dataEnd, TIMECODE_SCALE_ID);
	const timecodeScale = scale ? readUnsigned(head, scale.dataStart, scale.dataEnd) : DEFAULT_TIMECODE_SCALE_NS;
	const duration = [...DURATION_ELEMENT, ...encodeFloat64((durationSeconds * 1e9) / timecodeScale)];
	const infoData = head.subarray(info.dataStart, info.dataEnd);

	return new Uint8Array([
		...head.subarray(0, info.offset + info.idLength),
		...encodeSize(infoData.length + duration.length),
		...infoData,
		...duration,
		...head.subarray(info.dataEnd),
	]);
};

const WEBM_HEAD_BYTES = 64 * 1024;

export const addWebmDuration = async (blob: Blob, durationSeconds: number): Promise<Blob> => {
	const head = new Uint8Array(await blob.slice(0, WEBM_HEAD_BYTES).arrayBuffer());
	const patched = withWebmDuration(head, durationSeconds);
	return patched ? new Blob([patched, blob.slice(head.length)], { type: blob.type }) : blob;
};
