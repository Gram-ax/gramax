/**
 * @jest-environment node
 */

import MountFileProvider from "@core/FileProvider/MountFileProvider/MountFileProvider";
import Path from "@core/FileProvider/Path/Path";
import { makeBackend } from "@core/FileStructue/backend/testBackends";
import type { Catalog } from "@core/FileStructue/Catalog/Catalog";
import FileStructure from "@core/FileStructue/FileStructure";
import ArticleProvider from "@ext/articleProvider/logic/ArticleProvider";
import articleProviders from "@ext/articleProvider/logic/articleProviders";
import { mkdtempSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";

const PROVIDER_TYPES = ["agentSkill", "fragment", "prompt", "template"];

describe("provider directories of a catalog", () => {
	const fp = MountFileProvider.fromDefault(new Path(mkdtempSync(join(tmpdir(), "gx-provider-read-"))));
	const fs = new FileStructure(fp, false, [], makeBackend("js", fp));
	let reads: { catalog: string; type: string }[];

	const typesRead = (catalog: string) =>
		Array.from(new Set(reads.filter((r) => r.catalog === catalog).map((r) => r.type))).sort();
	const askEvery = (catalog: Catalog) =>
		Promise.all(articleProviders(catalog).map((provider) => provider.getArticle("missing")));

	beforeAll(async () => {
		for (const name of ["first", "second", "third", "fifth"]) await fp.write(new Path(`${name}/doc-root.yaml`), "");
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

	// The search pass and the backlinks build every catalog of the workspace and ask no provider anything.
	test("are not read when the catalog is built", async () => {
		await fs.getCatalogByPath(new Path("first"));
		await fs.getCatalogByPath(new Path("second"));

		expect(reads).toEqual([]);
	});

	test("are read on the first question, once, and only for the catalog asked", async () => {
		const catalog = await fs.getCatalogByPath(new Path("second"));
		await fs.getCatalogByPath(new Path("first"));

		await Promise.all([askEvery(catalog), askEvery(catalog)]);
		await askEvery(catalog);

		expect(typesRead("second")).toEqual(PROVIDER_TYPES);
		expect(typesRead("first")).toEqual([]);
		// The fragments read the legacy directory too.
		expect(reads).toHaveLength(PROVIDER_TYPES.length + 1);
	});

	test("are read again after a failed read", async () => {
		const catalog = await fs.getCatalogByPath(new Path("fifth"));
		const { templateProvider } = catalog.customProviders;
		jest.mocked(ArticleProvider.prototype.readArticles).mockRejectedValueOnce(new Error("disk went away"));

		await expect(templateProvider.getArticle("missing")).rejects.toThrow("disk went away");
		reads = [];
		await templateProvider.getArticle("missing");

		expect(typesRead("fifth")).toEqual(["template"]);
	});
});
