import type FileProvider from "@core/FileProvider/model/FileProvider";
import Path from "@core/FileProvider/Path/Path";
import freeResourcePath from "./freeResourcePath";

jest.mock("@core/Resource/ResourceTrash", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: class {
		namesIn = jest.fn().mockResolvedValue([]);
	},
}));

// «й» as «и» + U+0306 (NFD), the form macOS hands over for a file from Finder or a browser
const DECOMPOSED = "й";
const COMPOSED = "й";

const folder = (...names: string[]) =>
	({ getItems: async () => names.map((name) => ({ name })) }) as unknown as FileProvider;

describe("freeResourcePath", () => {
	it("names a new resource composed (NFC)", async () => {
		const path = await freeResourcePath(folder(), new Path("."), new Path("doc.docx"), `${DECOMPOSED}-doc`);

		expect(path.value).toBe(`./${COMPOSED}-doc.docx`);
	});

	it("does not reuse the name of a file stored decomposed", async () => {
		const path = await freeResourcePath(
			folder(`${DECOMPOSED}-doc.docx`),
			new Path("."),
			new Path("doc.docx"),
			`${COMPOSED}-doc`,
		);

		expect(path.value).not.toBe(`./${COMPOSED}-doc.docx`);
		expect(path.value.normalize("NFC")).toBe(path.value);
	});
});
