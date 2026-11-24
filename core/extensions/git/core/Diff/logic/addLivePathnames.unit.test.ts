/** @jest-environment node */
import Path from "@core/FileProvider/Path/Path";
import type { DiffFlattenTreeAnyItem } from "@ext/git/core/GitDiffItemCreator/RevisionDiffPresenter";
import { addLivePathnames } from "./addLivePathnames";

const liveArticle = { logicPath: "repo/new" };

const catalog = {
	basePath: new Path("repo"),
	findItemByItemPath: jest.fn((path: Path) => (path.value === "repo/new.md" ? liveArticle : null)),
	getPathname: jest.fn(async () => "team/repo/feature/-/new"),
};

const entry = (filepath: string) =>
	({
		type: "item",
		pathname: `ges.example.com/team/repo/feature/repo:commit-abc/${filepath}`,
		filepath: { new: filepath, old: filepath },
	}) as unknown as DiffFlattenTreeAnyItem;

describe("addLivePathnames", () => {
	test("gives an article that exists in the live catalog the pathname the live catalog has for it", async () => {
		const data = [entry("new.md")];

		await addLivePathnames(catalog as never, data);

		expect(data[0]).toMatchObject({ livePathname: "team/repo/feature/-/new" });
		expect(catalog.getPathname).toHaveBeenCalledWith(liveArticle);
	});

	test("leaves an article missing from the live catalog and the tree nodes as they are", async () => {
		const node = { type: "node", breadcrumbs: [], logicpath: "section" } as unknown as DiffFlattenTreeAnyItem;
		const data = [entry("gone.md"), node];

		await addLivePathnames(catalog as never, data);

		expect(data[0]).not.toHaveProperty("livePathname");
		expect(data[1]).not.toHaveProperty("livePathname");
	});
});
