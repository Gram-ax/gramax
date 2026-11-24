import type ReadOnlyFileProvider from "@core/FileProvider/model/ReadOnlyFileProvider";
import Path from "@core/FileProvider/Path/Path";
import { parseLfsPointer, readLfsPointer } from "./isLikelyLfsPointer";

const OID = "6e35e4c2e7ab5b2b1a6f3ef4b8c7d6a5e4f3c2b1a0918273645546372819a0b1";
const POINTER = `version https://git-lfs.github.com/spec/v1\noid sha256:${OID}\nsize 230210686\n`;
const PATH = new Path("docs/article/clip.mp4");

describe("parseLfsPointer", () => {
	it("reads oid and size", () => {
		expect(parseLfsPointer(Buffer.from(POINTER))).toEqual({ oid: OID, size: 230210686 });
	});

	it.each([
		["CRLF line ends", POINTER.replaceAll("\n", "\r\n")],
		["no newline after size", POINTER.trimEnd()],
	])("reads a pointer with %s", (_, text) => {
		expect(parseLfsPointer(Buffer.from(text))).toEqual({ oid: OID, size: 230210686 });
	});

	it.each([
		["plain text", "hello"],
		["an uppercase oid", POINTER.replace(OID, OID.toUpperCase())],
		["a pointer without size", POINTER.replace("size 230210686\n", "")],
		["a pointer with an unknown key", POINTER.replace("oid", "foo bar\noid")],
		["a line after size", `${POINTER}text\n`],
		["a file that only starts as a pointer", POINTER + "x".repeat(200)],
	])("rejects %s", (_, text) => {
		expect(parseLfsPointer(Buffer.from(text))).toBeNull();
	});
});

describe("readLfsPointer", () => {
	const fileOf = (content: string, size = content.length) => {
		const readAsBinary = jest.fn(async () => Buffer.from(content));
		const fp = { getStat: async () => ({ size }), readAsBinary } as unknown as ReadOnlyFileProvider;
		return { fp, readAsBinary };
	};

	it("reads the pointer a file holds", async () => {
		expect(await readLfsPointer(fileOf(POINTER).fp, PATH)).toEqual({ oid: OID, size: 230210686 });
	});

	it("does not read a file larger than a pointer", async () => {
		const { fp, readAsBinary } = fileOf("x", 5_000_000);
		expect(await readLfsPointer(fp, PATH)).toBeNull();
		expect(readAsBinary).not.toHaveBeenCalled();
	});

	it("takes a small file that is not a pointer for content", async () => {
		expect(await readLfsPointer(fileOf("not a pointer").fp, PATH)).toBeNull();
	});
});
