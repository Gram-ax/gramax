/**
 * An MP4 whose second half lies far from its first: `padding` bytes nobody reads are put into `mdat` between two
 * chunks near its middle, and every chunk offset past them is moved. The clip still plays as it did, but a seek
 * into its second half asks for bytes past the padding, so a player cannot have them from the response that read
 * the start of the file, and a server that streams by windows has to open another one.
 */

type Box = { type: string; start: number; headerSize: number; end: number };

const CONTAINERS = new Set(["moov", "trak", "mdia", "minf", "stbl"]);

const readBoxes = (file: Buffer, start: number, end: number): Box[] => {
	const boxes: Box[] = [];
	for (let offset = start; offset + 8 <= end; ) {
		const size32 = file.readUInt32BE(offset);
		const type = file.toString("latin1", offset + 4, offset + 8);
		const headerSize = size32 === 1 ? 16 : 8;
		const size = size32 === 1 ? Number(file.readBigUInt64BE(offset + 8)) : size32 === 0 ? end - offset : size32;
		if (size < headerSize || offset + size > end) throw new Error(`mp4: box ${type} at ${offset} is broken`);
		boxes.push({ type, start: offset, headerSize, end: offset + size });
		offset += size;
	}
	return boxes;
};

/** Chunk offset tables of every track: `stco` entries are 4 bytes wide, `co64` ones 8. */
const chunkOffsetTables = (file: Buffer, boxes: Box[]): Box[] =>
	boxes.flatMap((box) => {
		if (box.type === "stco" || box.type === "co64") return [box];
		if (!CONTAINERS.has(box.type)) return [];
		return chunkOffsetTables(file, readBoxes(file, box.start + box.headerSize, box.end));
	});

const forEachChunkOffset = (
	file: Buffer,
	table: Box,
	visit: (offset: number, write: (value: number) => void) => void,
) => {
	const wide = table.type === "co64";
	const count = file.readUInt32BE(table.start + table.headerSize + 4);
	let position = table.start + table.headerSize + 8;
	for (let i = 0; i < count; i++, position += wide ? 8 : 4) {
		const at = position;
		const offset = wide ? Number(file.readBigUInt64BE(at)) : file.readUInt32BE(at);
		visit(offset, (value) => (wide ? file.writeBigUInt64BE(BigInt(value), at) : file.writeUInt32BE(value, at)));
	}
};

export const padMp4 = (source: Buffer, padding: number): Buffer => {
	const file = Buffer.from(source);
	const top = readBoxes(file, 0, file.length);
	const mdat = top.find((box) => box.type === "mdat");
	if (!mdat) throw new Error("mp4: no mdat");
	if (mdat.headerSize !== 8 || mdat.end - mdat.start + padding > 0xffffffff)
		throw new Error("mp4: mdat does not fit a 32-bit size once padded");

	const tables = chunkOffsetTables(file, top);
	const offsets: number[] = [];
	for (const table of tables) forEachChunkOffset(file, table, (offset) => offsets.push(offset));
	const middle = (mdat.start + mdat.end) / 2;
	const cut = offsets
		.filter((offset) => offset > mdat.start + mdat.headerSize)
		.sort((a, b) => Math.abs(a - middle) - Math.abs(b - middle))[0];
	if (cut === undefined) throw new Error("mp4: no chunk to cut before");

	// `moov` before `mdat` keeps its place; one after it moves with the padding, but nothing points into `moov`.
	for (const table of tables)
		forEachChunkOffset(file, table, (offset, write) => {
			if (offset >= cut) write(offset + padding);
		});
	file.writeUInt32BE(mdat.end - mdat.start + padding, mdat.start);
	return Buffer.concat([file.subarray(0, cut), Buffer.alloc(padding), file.subarray(cut)]);
};
