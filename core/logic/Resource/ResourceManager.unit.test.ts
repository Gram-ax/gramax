import type FileProvider from "@core/FileProvider/model/FileProvider";
import Path from "@core/FileProvider/Path/Path";
import ResourceManager from "@core/Resource/ResourceManager";

const manager = () => new ResourceManager({} as FileProvider, new Path("docs/article.md"));

const setAll = (...paths: string[]) => {
	const rm = manager();
	paths.forEach((path) => rm.set(new Path(path)));
	return rm.resources.map((resource) => resource.value);
};

describe("ResourceManager.set", () => {
	test("keeps an ordinary catalog-relative resource", () => {
		expect(setAll("image.png", "./image2.png", "assets/sub/file.docx")).toEqual([
			"image.png",
			"./image2.png",
			"assets/sub/file.docx",
		]);
	});

	test("keeps names a real attachment can have", () => {
		expect(setAll("скриншот 1.png", "./отчёт/итог 2026.docx", "../shared/a.b.c.png", "img/12:30 shot.png")).toEqual(
			["скриншот 1.png", "./отчёт/итог 2026.docx", "../shared/a.b.c.png", "img/12:30 shot.png"],
		);
	});

	test("keeps the same resource once", () => {
		expect(setAll("image.png", "./image.png")).toEqual(["image.png"]);
	});

	test("rejects an absolute URL whatever its scheme", () => {
		expect(
			setAll(
				"https://host/img.png",
				"http://host/img.png",
				"vscode-file://vscode-app/img.png",
				"data:image/png;base64,iVBORw0KGgo=",
				"mailto:someone@example.com",
			),
		).toEqual([]);
	});

	test("rejects a protocol-relative reference", () => {
		expect(setAll("//host.vscode-cdn.net/img.png")).toEqual([]);
	});

	test("rejects the vscode webview URL that produced *.net&parentOrigin=…", () => {
		const url =
			"https://host.vscode-cdn.net&parentOrigin=vscode-file%3A%2F%2Fvscode-app" +
			"&purpose=webviewView&session=c7e07c21-6758-4b47-8b7e-d57218af949f";

		expect(setAll(url)).toEqual([]);
		expect(setAll(url.replace("https://", "https:/"))).toEqual([]);
	});
});

describe("ResourceManager.getContent", () => {
	const onDisk = (files: Record<string, string>) =>
		({
			exists: async (path: Path) => path.value in files,
			readAsBinary: async (path: Path) => {
				if (!(path.value in files)) throw new Error(`no such file: ${path.value}`);
				return Buffer.from(files[path.value]);
			},
		}) as unknown as FileProvider;

	test("reads a file whose name a link wrote URL-encoded", async () => {
		const rm = new ResourceManager(onDisk({ "docs/КП NAOS Aspect.xlsx": "xlsx" }), new Path("docs"));

		const content = await rm.getContent(new Path("./КП%20NAOS%20Aspect.xlsx"));

		expect(content?.toString()).toBe("xlsx");
	});

	test("reports the file on disk to content-read, so a lazy LFS pull finds it", async () => {
		const rm = new ResourceManager(onDisk({ "docs/My File.xlsx": "pointer" }), new Path("docs"));
		const read: string[] = [];
		rm.events.on("content-read", ({ path }) => {
			read.push(path.value);
		});

		await rm.getContent(new Path("./My%20File.xlsx"));

		expect(read).toEqual(["docs/My File.xlsx"]);
	});

	test("prefers a file whose name holds %20 literally", async () => {
		const rm = new ResourceManager(
			onDisk({ "docs/My%20File.xlsx": "literal", "docs/My File.xlsx": "decoded" }),
			new Path("docs"),
		);

		expect((await rm.getContent(new Path("./My%20File.xlsx")))?.toString()).toBe("literal");
	});

	test("never lets an encoded separator or .. leave the article's folder", async () => {
		const rm = new ResourceManager(
			onDisk({ "secret.png": "secret", "docs/a/b.png": "nested", "other/c.png": "other" }),
			new Path("docs"),
		);

		expect(await rm.getContent(new Path("./..%2Fsecret.png"))).toBeNull();
		expect(await rm.getContent(new Path("./%2E%2E/secret.png"))).toBeNull();
		expect(await rm.getContent(new Path("./..%5Cother%5Cc.png"))).toBeNull();
		expect(await rm.exists(new Path("./a%2Fb.png"))).toBe(false);
	});

	test("never decodes into a file the portal keeps from readers", async () => {
		const rm = new ResourceManager(
			onDisk({ "docs/.git/config": "remote", "docs/article.comments.yaml": "comments" }),
			new Path("docs"),
		);

		expect(await rm.getContent(new Path("./%2Egit/config"))).toBeNull();
		expect(await rm.getContent(new Path("./article.comments%2Eyaml"))).toBeNull();
		expect(await rm.getContent(new Path("./.%67it/config"))).toBeNull();
		expect(await rm.getContent(new Path("./article.comments.yam%6C"))).toBeNull();
	});

	test("keeps a name with a lone % that is not an escape", async () => {
		const rm = new ResourceManager(onDisk({ "docs/100% done.xlsx": "done" }), new Path("docs"));

		expect((await rm.getContent(new Path("./100% done.xlsx")))?.toString()).toBe("done");
		expect(await rm.exists(new Path("./100%25%20done.xlsx"))).toBe(true);
	});
});
