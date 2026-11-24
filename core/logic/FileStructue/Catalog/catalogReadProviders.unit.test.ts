/**
 * @jest-environment node
 */

import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";
import MountFileProvider from "@core/FileProvider/MountFileProvider/MountFileProvider";
import Path from "@core/FileProvider/Path/Path";
import { makeBackend } from "@core/FileStructue/backend/testBackends";
import type { Catalog } from "@core/FileStructue/Catalog/Catalog";
import FileStructure from "@core/FileStructue/FileStructure";
import ArticleProvider from "@ext/articleProvider/logic/ArticleProvider";
import { mkdtempSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";

setFlagsFromString("--expose-gc");
const collectGarbage = runInNewContext("gc") as () => void;

const PROVIDER_TYPES = ["agentSkill", "fragment", "prompt", "template"];

describe("catalog-read on the catalog events", () => {
	const fp = MountFileProvider.fromDefault(new Path(mkdtempSync(join(tmpdir(), "gx-provider-read-"))));
	const fs = new FileStructure(fp, false, [], makeBackend("js", fp));
	let reads: { catalog: string; type: string }[];

	const typesRead = (catalog: string) =>
		Array.from(new Set(reads.filter((r) => r.catalog === catalog).map((r) => r.type))).sort();

	beforeAll(async () => {
		for (const name of ["first", "second", "third", "fourth"])
			await fp.write(new Path(`${name}/doc-root.yaml`), "");
	});
	beforeEach(() => {
		reads = [];
		jest.spyOn(ArticleProvider.prototype, "readArticles").mockImplementation(async function (
			this: ArticleProvider,
		) {
			reads.push({ catalog: (Reflect.get(this, "_catalog") as Catalog).name, type: this.type });
		});
	});
	afterAll(() => fp.delete(Path.empty));
	afterEach(() => jest.restoreAllMocks());

	test("loading a catalog reads its own providers and leaves the providers of the other catalogs alone", async () => {
		await fs.getCatalogByPath(new Path("first"));
		const readsOfFirst = reads.length;
		await fs.getCatalogByPath(new Path("second"));

		expect(typesRead("first")).toEqual(PROVIDER_TYPES);
		expect(reads.filter((r) => r.catalog === "first")).toHaveLength(readsOfFirst);
		expect(typesRead("second")).toEqual(PROVIDER_TYPES);
	});

	test("the providers read when their catalog announces catalog-read", async () => {
		const catalog = await fs.getCatalogByPath(new Path("third"));
		reads = [];

		await catalog.events.emit("catalog-read", { catalog });

		expect(typesRead("third")).toEqual(PROVIDER_TYPES);
	});

	test("the providers keep reading once the emitter sheds listeners whose tokens were collected", async () => {
		const catalog = await fs.getCatalogByPath(new Path("fourth"));
		reads = [];
		await new Promise((done) => setImmediate(done));
		collectGarbage();
		// Subscribing is what makes the emitter drop listeners whose tokens are gone.
		const another = catalog.events.on("catalog-read", () => {});

		await catalog.events.emit("catalog-read", { catalog });

		catalog.events.off(another);
		expect(typesRead("fourth")).toEqual(PROVIDER_TYPES);
	});
});
