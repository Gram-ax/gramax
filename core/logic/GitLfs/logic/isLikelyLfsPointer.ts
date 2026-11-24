import type ReadOnlyFileProvider from "@core/FileProvider/model/ReadOnlyFileProvider";
import type Path from "@core/FileProvider/Path/Path";

/** LFS pointer files are tiny text stubs; anything larger is real content and never a pointer. */
export const LFS_POINTER_MAX_SIZE = 200;

export type LfsPointer = { oid: string; size: number };

const VERSION = "https://git-lfs.github.com/spec/v1";
const OID = /^sha256:([0-9a-f]{64})$/;
const SIZE = /^\d+$/;
const EXTENSION_KEY = /^ext-\d-\w+$/;

// As git-lfs decodes one: `version`, `oid`, `size` in this order, `ext-*` lines anywhere, CRLF and blank lines allowed.
const readPointerText = (text: string): LfsPointer | null => {
	const values: string[] = [];
	for (const line of text.split(/\r?\n/)) {
		if (!line) continue;
		const space = line.indexOf(" ");
		if (space < 1) return null;
		const key = line.slice(0, space);
		if (EXTENSION_KEY.test(key)) continue;
		if (key !== ["version", "oid", "size"][values.length]) return null;
		values.push(line.slice(space + 1));
	}
	const [version, oid, size] = values;
	const hex = oid?.match(OID)?.[1];
	if (version !== VERSION || !hex || !SIZE.test(size ?? "")) return null;
	return { oid: hex, size: Number(size) };
};

export const isLikelyLfsPointer = (buf: Buffer): boolean => {
	const signature = Buffer.from("version https://git-lfs.github.com/spec/v1");

	if (!buf) return false;
	if (buf.length < 100 || buf.length > LFS_POINTER_MAX_SIZE) return false;

	for (let i = 0; i < signature.length; i++) {
		if (buf.readInt8(i) !== signature.readInt8(i)) return false;
	}

	return true;
};

export const parseLfsPointer = (buf: Buffer): LfsPointer | null => {
	const pointer = isLikelyLfsPointer(buf) ? readPointerText(buf.toString()) : null;
	return pointer && Number.isSafeInteger(pointer.size) ? pointer : null;
};

/** The pointer a file of a working copy holds. A file too large to be one is not read. */
export const readLfsPointer = async (fp: ReadOnlyFileProvider, path: Path): Promise<LfsPointer | null> => {
	if ((await fp.getStat(path)).size > LFS_POINTER_MAX_SIZE) return null;
	return parseLfsPointer(await fp.readAsBinary(path));
};
