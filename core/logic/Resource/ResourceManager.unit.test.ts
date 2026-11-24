import type Context from "@core/Context/Context";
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

describe("ResourceManager with a link and a file name in different Unicode forms", () => {
	// «й» as «и» + U+0306 (NFD) and as one code point (NFC); the fake file system compares names byte by byte, as
	// Linux, NTFS and a git tree do
	const decomposed = "docs/\u0438\u0306.docx";
	const composed = "docs/\u0439.docx";

	const byteExactFp = (files: string[]) => {
		const existing = new Set(files);
		const moves: [string, string][] = [];
		const fp = {
			exists: async (path: Path) => existing.has(path.value),
			readAsBinary: async (path: Path) => Buffer.from(path.value),
			move: async (from: Path, to: Path) => {
				moves.push([from.value, to.value]);
				existing.delete(from.value);
				existing.add(to.value);
			},
		} as unknown as FileProvider;
		return { fp, moves };
	};

	test("reads the file stored composed through a decomposed link, and the other way round", async () => {
		for (const [stored, link] of [
			[composed, decomposed],
			[decomposed, composed],
		]) {
			const { fp } = byteExactFp([stored]);
			const rm = new ResourceManager(fp, new Path("docs"));
			const linkPath = new Path(`./${new Path(link).nameWithExtension}`);

			expect(await rm.exists(linkPath)).toBe(true);
			expect((await rm.getContent(linkPath, undefined, true)).toString()).toBe(stored);
		}
	});

	test("tells LFS the name the file is stored under", async () => {
		const { fp } = byteExactFp([composed]);
		const rm = new ResourceManager(fp, new Path("docs"));
		const read: string[] = [];
		rm.events.on("content-read", ({ path }) => void read.push(path.value));

		await rm.getContent(new Path(`./${new Path(decomposed).nameWithExtension}`));

		expect(read).toEqual([composed]);
	});

	test("moves the stored file when the article moves", async () => {
		const { fp, moves } = byteExactFp([composed]);
		const rm = new ResourceManager(fp, new Path("docs"));
		rm.set(new Path(`./${new Path(decomposed).nameWithExtension}`));

		rm.setNewBasePath(new Path("docs/b"));
		await rm.move(new Path("docs/a.md"), new Path("docs/b/_index.md"));

		expect(moves).toEqual([[composed, `docs/b/${new Path(decomposed).nameWithExtension}`]]);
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

	test("finds a file stored composed through a URL-encoded decomposed link", async () => {
		// «й» as «и» + U+0306 (NFD) in the link, percent-encoded; the file is stored as one code point (NFC)
		const rm = new ResourceManager(onDisk({ "docs/\u0439.docx": "docx" }), new Path("docs"));

		expect((await rm.getContent(new Path("./%D0%B8%CC%86.docx")))?.toString()).toBe("docx");
		expect(await rm.exists(new Path("./%D0%B8%CC%86.docx"))).toBe(true);
	});

	test("does not throw on a lone % when it moves the article's files", async () => {
		const files: Record<string, string> = { "docs/100% done.xlsx": "done" };
		const fp = {
			...onDisk(files),
			move: async (from: Path, to: Path) => {
				files[to.value] = files[from.value];
				delete files[from.value];
			},
		} as unknown as FileProvider;
		const rm = new ResourceManager(fp, new Path("docs"));
		rm.set(new Path("./100% done.xlsx"));

		rm.setNewBasePath(new Path("docs/b"));
		await rm.move(new Path("docs/a.md"), new Path("docs/b/_index.md"));

		expect(Object.keys(files)).toEqual(["docs/b/100% done.xlsx"]);
	});

	test("keeps a name with a lone % that is not an escape", async () => {
		const rm = new ResourceManager(onDisk({ "docs/100% done.xlsx": "done" }), new Path("docs"));

		expect((await rm.getContent(new Path("./100% done.xlsx")))?.toString()).toBe("done");
		expect(await rm.exists(new Path("./100%25%20done.xlsx"))).toBe(true);
	});
});

describe("ResourceManager.withContext", () => {
	const readingManager = () => {
		const fp = {
			exists: async () => true,
			readAsBinary: async () => Buffer.from("content"),
		} as unknown as FileProvider;
		const rm = new ResourceManager(fp, new Path("docs"));
		const seen: unknown[] = [];
		rm.events.on("content-read", ({ ctx }) => {
			seen.push(ctx);
		});
		return { rm, seen };
	};

	test("its reads carry the request, which the lazy LFS loader needs to reach the storage", async () => {
		const { rm, seen } = readingManager();
		const ctx = { user: "reader" } as unknown as Context;

		expect((await rm.withContext(ctx).getContent(new Path("./a.png"))).toString()).toBe("content");
		expect(seen).toEqual([ctx]);
	});

	test("leaves the manager it came from reading without a request", async () => {
		const { rm, seen } = readingManager();
		rm.withContext({} as Context);

		await rm.getContent(new Path("./a.png"));
		expect(seen).toEqual([undefined]);
	});
});
