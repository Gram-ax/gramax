import Path from "@core/FileProvider/Path/Path";
import type FileProvider from "../model/FileProvider";
import { createZipArchive, downloadZipArchive } from "./createZipArchive";

type FakeEntry = {
	name: string;
	path: Path;
	isDirectory: () => boolean;
};

const createFakeFileProvider = (files: Record<string, Uint8Array>): FileProvider => {
	const entries: FakeEntry[] = Object.keys(files).map((name) => ({
		name,
		path: new Path(`catalog/${name}`),
		isDirectory: () => false,
	}));

	return {
		exists: jest.fn(async () => true),
		isFolder: jest.fn(async () => true),
		getItems: jest.fn(async () => entries),
		readAsBinary: jest.fn(async (path: Path) => {
			const name = path.value.replace(/^catalog\//, "");
			return Buffer.from(files[name]);
		}),
	} as unknown as FileProvider;
};

describe("createZipArchive", () => {
	it("reports monotonically increasing progress from reading files through compression", async () => {
		const fp = createFakeFileProvider({
			"a.md": new Uint8Array([1, 2, 3, 4]),
			"b.md": new Uint8Array([5, 6, 7, 8]),
		});
		const reported: number[] = [];

		const data = await createZipArchive(fp, new Path("catalog"), {
			onProgress: (percent) => reported.push(percent),
		});

		expect(data.byteLength).toBeGreaterThan(0);
		expect(reported.length).toBeGreaterThanOrEqual(2);
		expect(reported[0]).toBe(25);
		expect(reported).toContain(50);
		expect(reported.at(-1)).toBe(100);
		for (let i = 1; i < reported.length; i++) {
			expect(reported[i]).toBeGreaterThanOrEqual(reported[i - 1]);
		}
	});

	it("aborts while reading files when the signal is triggered", async () => {
		const controller = new AbortController();
		const fp = createFakeFileProvider({
			"a.md": new Uint8Array([1, 2]),
			"b.md": new Uint8Array([3, 4]),
		});
		(fp.readAsBinary as jest.Mock).mockImplementationOnce(async () => {
			controller.abort();
			return Buffer.from([1, 2]);
		});

		await expect(createZipArchive(fp, new Path("catalog"), { signal: controller.signal })).rejects.toMatchObject({
			name: "AbortError",
		});
		expect(fp.readAsBinary).toHaveBeenCalledTimes(1);
	});

	it("returns false from downloadZipArchive without triggering a download when aborted", async () => {
		const controller = new AbortController();
		controller.abort();
		const fp = createFakeFileProvider({ "a.md": new Uint8Array([1]) });

		const downloaded = await downloadZipArchive(fp, new Path("catalog"), "catalog", {
			signal: controller.signal,
		});

		expect(downloaded).toBe(false);
		expect(fp.readAsBinary).not.toHaveBeenCalled();
	});
});
