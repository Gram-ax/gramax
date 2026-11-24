/** @jest-environment node */
import type FileProvider from "@core/FileProvider/model/FileProvider";
import { WidgetsAsset } from "./WidgetsAsset";

const id = "12345678-1234-1234-1234-123456789abc";
const setup = (caseInsensitive = false) => {
	const files = new Map<string, string | Buffer>();
	const storedPath = (path: string) =>
		caseInsensitive ? ([...files.keys()].find((name) => name.toLowerCase() === path.toLowerCase()) ?? path) : path;
	const fp = {
		exists: jest.fn(
			async (path) =>
				files.has(storedPath(path.value)) ||
				[...files.keys()].some((name) => name.startsWith(`${path.value}/`)),
		),
		read: jest.fn(async (path) => files.get(storedPath(path.value))),
		readAsBinary: jest.fn(async (path) => {
			const value = files.get(storedPath(path.value));
			if (value === undefined) throw new Error("File missing");
			return Buffer.from(value);
		}),
		readdir: jest.fn(async (path) => [
			...new Set(
				[...files.keys()]
					.filter((name) => name.startsWith(`${path.value}/`))
					.map((name) => name.slice(path.value.length + 1).split("/")[0]),
			),
		]),
		write: jest.fn(async (path, data) => {
			files.set(storedPath(path.value), data);
		}),
		delete: jest.fn(async (path) => {
			files.delete(storedPath(path.value));
		}),
		createRootPathIfNeed: jest.fn(),
	};
	return { asset: new WidgetsAsset(fp as unknown as FileProvider), files, fp };
};

test("persists Markdown separately and reads it after reopening assets", async () => {
	const { asset, fp, files } = setup();
	expect(await asset.getMarkdown(id)).toBeNull();
	await asset.setMarkdown(id, "# Hello\n\n**World**\n");
	expect(files.get(`widgets/${id}.md`)).toBe("# Hello\n\n**World**\n");
	expect(await new WidgetsAsset(fp as unknown as FileProvider).getMarkdown(id)).toBe("# Hello\n\n**World**\n");
});

test("propagates read failures so an unreadable document cannot be replaced with an empty one", async () => {
	const { asset, fp } = setup();
	fp.exists.mockResolvedValue(true);
	fp.read.mockRejectedValue(new Error("disk unavailable"));
	await expect(asset.getMarkdown(id)).rejects.toThrow("disk unavailable");
});

test("rejects paths outside widget assets", async () => {
	const { asset, fp } = setup();
	expect(() => asset.setMarkdown("../other", "text")).toThrow();
	expect(fp.write).not.toHaveBeenCalled();
});

test("adding a different file with a case-only name difference chooses a free name", async () => {
	const { asset, files } = setup();
	await asset.setResource(id, "Image.png", Buffer.from("first"));
	expect(await asset.addResource(id, "image.png", Buffer.from("second"))).toBe("image-2.png");
	expect(files.get(`widgets/${id}/Image.png`)).toEqual(Buffer.from("first"));
	expect(files.get(`widgets/${id}/image-2.png`)).toEqual(Buffer.from("second"));
});

test("identical bytes reuse the existing spelling of a case-insensitive name", async () => {
	const { asset, fp } = setup();
	await asset.setResource(id, "Image.png", Buffer.from("first"));
	fp.write.mockClear();
	expect(await asset.addResource(id, "image.png", Buffer.from("first"))).toBe("Image.png");
	expect(fp.write).not.toHaveBeenCalled();
});

test("normalizes an uploaded name before writing it", async () => {
	const { asset } = setup();
	expect(await asset.addResource(id, "Report 10:30?.png. ", Buffer.from("file"))).toBe("Report 10_30_.png");
});

test.each<Record<string, string>>([
	{ "Image.png": "YQ==", "image.png": "Yg==" },
	{ "valid.png": "YQ==", "bad?.png": "Yg==" },
	{ "CON.png": "YQ==" },
])("rejects non-portable synchronized names before writing any files: %j", async (resources) => {
	const { asset, fp } = setup();
	await expect(asset.sync([{ id, markdown: "Text", resources }], [], [id])).rejects.toThrow();
	expect(fp.write).not.toHaveBeenCalled();
});

test.each([false, true])(
	"sync replaces a stale case alias (case-insensitive filesystem: %s)",
	async (caseInsensitive) => {
		const { asset, files } = setup(caseInsensitive);
		await asset.setResource(id, "Image.png", Buffer.from("old image"));
		await asset.setResource(id, "draft.png", Buffer.from("unsaved attachment"));
		const markdown = `![image](./${id}/image.png)`;
		const documents = [{ id, markdown, resources: { "image.png": "cmVtb3Rl" } }];
		await asset.sync(documents, [], [id]);
		expect(files.has(`widgets/${id}/Image.png`)).toBe(false);
		expect(files.get(`widgets/${id}/image.png`)).toEqual(Buffer.from("remote"));
		expect(files.get(`widgets/${id}/draft.png`)).toEqual(Buffer.from("unsaved attachment"));
		expect(await asset.getMarkdown(id)).toBe(markdown);
		await expect(asset.sync(documents, [id], [id])).resolves.toBeUndefined();
	},
);

test("reads a local file and its downloaded GES Cloud copy separately", async () => {
	const { asset } = setup();
	const hash = "1".repeat(64);
	await asset.setCloudContent(id, { hash, resourceNames: ["image.png"] });
	await asset.setCloudResource(id, hash, "image.png", Buffer.from("cloud"));
	expect(await asset.getLocalResource(id, "image.png")).toBeNull();
	expect(await asset.getResource(id, "image.png")).toEqual(Buffer.from("cloud"));
	await asset.setResource(id, "image.png", Buffer.from("local"));
	expect(await asset.getLocalResource(id, "image.png")).toEqual(Buffer.from("local"));
	expect(await asset.getCloudResource(id, hash, "image.png")).toEqual(Buffer.from("cloud"));
	expect(await asset.getCloudResource(id, "2".repeat(64), "image.png")).toBeNull();
	expect(await asset.getResource(id, "image.png")).toEqual(Buffer.from("local"));
});
