import { readFileSync } from "fs";
import { resolve } from "path";
import { inflateRawSync } from "zlib";
import { listZipEntries, readZipEntry } from "./zipArchive";

const sample = (name: string) => new Uint8Array(readFileSync(resolve(__dirname, "fixtures", name)));
const inflateRaw = (data: Uint8Array) => new Uint8Array(inflateRawSync(data));

describe("zip archive", () => {
	test("lists entries with their unpacked size without unpacking them", () => {
		const entries = listZipEntries(sample("huge.xlsx"));

		expect(entries.find((entry) => entry.name === "xl/worksheets/padding.xml")).toMatchObject({
			size: 30 * 1024 * 1024,
		});
		expect(entries.map((entry) => entry.name)).toContain("xl/workbook.xml");
	});

	test("unpacks a single entry", () => {
		const data = sample("obuchenie.pptx");
		const entry = listZipEntries(data).find((x) => x.name === "ppt/presentation.xml");

		expect(new TextDecoder().decode(readZipEntry(data, entry, inflateRaw))).toContain("sldIdLst");
	});

	test("does not unpack an entry that declares more than deflate can give", () => {
		const data = sample("obuchenie.pptx");
		const entry = listZipEntries(data).find((x) => x.name === "ppt/presentation.xml");
		const inflate = jest.fn(inflateRaw);

		expect(readZipEntry(data, { ...entry, size: entry.compressedSize * 1033 }, inflate)).toBeUndefined();
		expect(inflate).not.toHaveBeenCalled();
	});

	test("does not take other data for a zip archive", () => {
		expect(listZipEntries(sample("tarify.xls"))).toBeUndefined();
		expect(listZipEntries(new Uint8Array(10))).toBeUndefined();
	});
});
