const BLOCK = 512;

const octal = (value: number, length: number) => `${value.toString(8).padStart(length - 1, "0")}\0`;

const fileHeader = (path: string, size: number): Buffer => {
	if (Buffer.byteLength(path) > 100) throw new Error(`A ustar header takes at most 100 bytes of a path: ${path}`);
	const block = Buffer.alloc(BLOCK);
	block.write(path, 0);
	block.write(octal(0o644, 8), 100);
	block.write(octal(0, 8), 108);
	block.write(octal(0, 8), 116);
	block.write(octal(size, 12), 124);
	block.write(octal(0, 12), 136);
	block.write(" ".repeat(8), 148);
	block.write("0", 156);
	block.write("ustar\0", 257);
	block.write("00", 263);
	const checksum = block.reduce((sum, byte) => sum + byte, 0);
	block.write(`${checksum.toString(8).padStart(6, "0")}\0 `, 148);
	return block;
};

/** A tar archive of `files`, by their paths, as GitLab writes one: everything under a folder of the project's name. */
export const tarArchive = (files: Record<string, string | Buffer>, folder = "catalog-0123abcd"): Buffer =>
	Buffer.concat([
		...Object.entries(files).flatMap(([path, content]) => {
			const data = Buffer.from(content);
			const padding = Buffer.alloc((BLOCK - (data.length % BLOCK)) % BLOCK);
			return [fileHeader(`${folder}/${path}`, data.length), data, padding];
		}),
		Buffer.alloc(BLOCK * 2),
	]);
