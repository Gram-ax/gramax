/**
 * @jest-environment node
 */
import Path from "@core/FileProvider/Path/Path";
import type FileStructure from "@core/FileStructue/FileStructure";
import { GesCloudApi } from "@ext/enterprise-cloud/GesCloudApi";
import type { StaticSiteCopyStorageData } from "@ext/enterprise-cloud/types/StaticSiteCopy";
import SourceType from "@ext/storage/logic/SourceDataProvider/model/SourceType";
import { copyStaticSite, siteCopyCatalogPath } from "./copyStaticSite";

const BLOCK = 512;
const PREFIX = "docs-0123abcd";
const encoder = new TextEncoder();

const header = (name: string, size: number, flag: string) => {
	const block = new Uint8Array(BLOCK);
	block.set(encoder.encode(name), 0);
	block.set(encoder.encode(`${size.toString(8).padStart(11, "0")}\0`), 124);
	block.set(encoder.encode(flag), 156);
	block.set(encoder.encode("ustar\0"), 257);
	return block;
};

const entry = (name: string, content = "", flag = "0") => {
	const data = encoder.encode(content);
	const padded = new Uint8Array(Math.ceil(data.length / BLOCK) * BLOCK);
	padded.set(data);
	return [...header(name, data.length, flag), ...padded];
};

const toStream = (bytes: number[]) =>
	new ReadableStream<Uint8Array>({
		start(controller) {
			for (let at = 0; at < bytes.length; at += 300)
				controller.enqueue(Uint8Array.from(bytes.slice(at, at + 300)));
			controller.close();
		},
	});

const data: StaticSiteCopyStorageData = {
	name: "docs",
	source: {
		sourceType: SourceType.gesCloudSite,
		userName: "",
		userEmail: "",
		gesCloudUrl: "https://org.gramax.test",
		siteId: "0123456789abcdef",
		scopePath: "",
	},
};

const dataOf = (scopePath: string): StaticSiteCopyStorageData => ({ ...data, source: { ...data.source, scopePath } });

const makeFs = () => {
	const written = new Map<string, string>();
	const folders: string[] = [];
	const fp = {
		stopWatch: jest.fn(),
		startWatch: jest.fn(),
		mkdir: jest.fn(async (path: Path) => void folders.push(path.value)),
		write: jest.fn(async (path: Path, content: Buffer) => void written.set(path.value, content.toString())),
	};
	return { fs: { fp } as unknown as FileStructure, fp, written, folders };
};

describe("copyStaticSite", () => {
	afterEach(() => jest.restoreAllMocks());

	it("writes the files of the archive into the catalog folder", async () => {
		const archive = [
			...entry(`${PREFIX}/`, "", "5"),
			...entry(`${PREFIX}/.doc-root.yaml`, "title: Docs"),
			...entry(`${PREFIX}/section/`, "", "5"),
			...entry(`${PREFIX}/section/article.md`, "x".repeat(700)),
			...new Uint8Array(BLOCK * 2),
		];
		jest.spyOn(GesCloudApi.prototype, "getStaticSiteCopyArchive").mockResolvedValue(toStream(archive));
		const { fs, fp, written, folders } = makeFs();

		await copyStaticSite({ fs, data, catalogPath: new Path("docs"), signal: new AbortController().signal });

		expect(Object.fromEntries(written)).toEqual({
			"docs/.doc-root.yaml": "title: Docs",
			"docs/section/article.md": "x".repeat(700),
		});
		expect(folders).toEqual(["docs", "docs/section"]);
		expect(fp.startWatch).toHaveBeenCalled();
	});

	it("copies a section as the folder at the root of the copy", async () => {
		const archive = [
			...entry(`${PREFIX}/docs/.doc-root.yaml`, "title: Docs"),
			...entry(`${PREFIX}/.gramax/snippets/note.md`, "note"),
			...entry(`${PREFIX}/docs/guide/_index.md`, "About"),
			...entry(`${PREFIX}/docs/guide/setup/`, "", "5"),
			...entry(`${PREFIX}/docs/guide/setup/_index.md`, "Setup"),
			...entry(`${PREFIX}/docs/guide/setup/image.png`, "png"),
			...new Uint8Array(BLOCK * 2),
		];
		jest.spyOn(GesCloudApi.prototype, "getStaticSiteCopyArchive").mockResolvedValue(toStream(archive));
		const { fs, written, folders } = makeFs();

		await copyStaticSite({
			fs,
			data: dataOf("docs/guide"),
			catalogPath: new Path("docs"),
			signal: new AbortController().signal,
		});

		expect(Object.fromEntries(written)).toEqual({
			"docs/.doc-root.yaml": "title: Docs",
			"docs/.gramax/snippets/note.md": "note",
			"docs/guide/_index.md": "About",
			"docs/guide/setup/_index.md": "Setup",
			"docs/guide/setup/image.png": "png",
		});
		expect(folders).toEqual(["docs", "docs/guide/setup"]);
	});

	it("makes an article the root of the copy with the files of its folder", async () => {
		const archive = [
			...entry(`${PREFIX}/.doc-root.yaml`, "title: Docs"),
			...entry(`${PREFIX}/guide/setup.md`, "setup"),
			...entry(`${PREFIX}/guide/setup.png`, "png"),
			...new Uint8Array(BLOCK * 2),
		];
		jest.spyOn(GesCloudApi.prototype, "getStaticSiteCopyArchive").mockResolvedValue(toStream(archive));
		const { fs, written } = makeFs();

		await copyStaticSite({
			fs,
			data: dataOf("guide/setup.md"),
			catalogPath: new Path("docs"),
			signal: new AbortController().signal,
		});

		expect(Object.fromEntries(written)).toEqual({
			"docs/.doc-root.yaml": "title: Docs",
			"docs/setup.md": "setup",
			"docs/setup.png": "png",
		});
	});

	it("skips a file the copy has no place for and copies the rest", async () => {
		const archive = [
			...entry(`${PREFIX}/other/a.png`, "a"),
			...entry(`${PREFIX}/docs/guide/_index.md`, "About"),
			...new Uint8Array(BLOCK * 2),
		];
		jest.spyOn(GesCloudApi.prototype, "getStaticSiteCopyArchive").mockResolvedValue(toStream(archive));
		const { fs, written } = makeFs();

		await copyStaticSite({
			fs,
			data: dataOf("docs/guide"),
			catalogPath: new Path("docs"),
			signal: new AbortController().signal,
		});

		expect(Object.fromEntries(written)).toEqual({ "docs/guide/_index.md": "About" });
	});

	it("fails on an archive cut before its end", async () => {
		const archive = entry(`${PREFIX}/article.md`, "text").slice(0, BLOCK + 2);
		jest.spyOn(GesCloudApi.prototype, "getStaticSiteCopyArchive").mockResolvedValue(toStream(archive));
		const { fs, fp } = makeFs();

		await expect(
			copyStaticSite({ fs, data, catalogPath: new Path("docs"), signal: new AbortController().signal }),
		).rejects.toThrow(/ends before/);
		expect(fp.startWatch).toHaveBeenCalled();
	});
});

describe("siteCopyCatalogPath", () => {
	it("takes the path inside the folder GitLab adds", () => {
		expect(siteCopyCatalogPath(`${PREFIX}/a/b.md`)).toBe("a/b.md");
		expect(siteCopyCatalogPath(`${PREFIX}/`)).toBeNull();
	});

	it("refuses a path that leaves the catalog", () => {
		expect(() => siteCopyCatalogPath(`${PREFIX}/../etc/passwd`)).toThrow();
		expect(() => siteCopyCatalogPath("/etc/passwd")).toThrow();
	});
});
