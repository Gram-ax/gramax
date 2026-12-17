import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { getConfig } from "@app/config/AppConfig";
import getApp from "@app/node/app";
import type Application from "@app/types/Application";
import DiskFileProvider from "@core/FileProvider/DiskFileProvider/DiskFileProvider";
import Path from "@core/FileProvider/Path/Path";

let root: string;
let app: Application;

const write = (path: string, content: string) => {
	mkdirSync(dirname(join(root, path)), { recursive: true });
	writeFileSync(join(root, path), content);
};

const workspace = () => app.wm.current();

describe("Catalog.update", () => {
	beforeAll(async () => {
		root = mkdtempSync(join(tmpdir(), "gx-catalog-update-"));
		process.env.ROOT_PATH = root;
		write("notes/.doc-root.yaml", "title: Notes\n");
		write("notes/plan.md", "---\ntitle: Plan\n---\n\nplan\n");
		execFileSync("git", ["init", "-q"], { cwd: join(root, "notes") });
		for (const name of ["direct", "props"]) {
			write(`${name}/.doc-root.yaml`, "title: Before\n");
			execFileSync("git", ["init", "-q"], { cwd: join(root, name) });
		}
		write("nested/old/.doc-root.yaml", "title: Nested\n");
		write("nested/old/page.md", "# Page\n");
		app = await getApp({ ...getConfig(), isReadOnly: false });
	});

	afterAll(() => {
		rmSync(root, { recursive: true, force: true });
	});

	test("a catalog that git changed twice reports one sync of its repository once", async () => {
		const { repo } = await workspace().getContextlessCatalog("notes");
		await repo.gvc.events.emit("files-changed", { items: [] });
		await repo.gvc.events.emit("files-changed", { items: [] });
		const reported: string[] = [];
		const token = workspace().events.on("sync", ({ catalog }) => {
			reported.push(catalog.name);
		});

		await repo.events.emit("sync", { repo, isVersionChanged: false });
		workspace().events.off(token);

		expect(reported).toEqual(["notes"]);
	});

	test("a write after git changed the catalog twice is staged in the index once", async () => {
		const { repo } = await workspace().getContextlessCatalog("notes");
		await repo.gvc.events.emit("files-changed", { items: [] });
		await repo.gvc.events.emit("files-changed", { items: [] });
		const staged = jest.spyOn(repo as never, "_gitIndexAddFiles" as never);

		await DiskFileProvider.events.emit("write", { path: new Path(join(root, "notes/plan.md")), data: "plan" });
		const stagings = staged.mock.calls.length;
		staged.mockRestore();

		expect(stagings).toBe(1);
	});

	test.each(["direct", "props"])(
		"registers the renamed catalog and repository when renaming via %s",
		async (name) => {
			const catalog = await workspace().getContextlessCatalog(name);
			const next = `${name}-renamed`;
			if (name === "direct") await catalog.updateName(next);
			else {
				const ctx = await app.contextFactory.fromWeb({ language: "en" });
				await catalog.updateProps({ title: "After", url: next }, app.resourceUpdaterFactory.withContext(ctx));
			}

			expect(workspace().getAllCatalogs().has(name)).toBe(false);
			const renamed = await workspace().getContextlessCatalog(next);
			expect(renamed.basePath.value).toBe(next);
			expect(renamed.repo.absolutePath.value).toBe(join(root, next));
			expect(catalog.name).toBe(next);
			if (name === "props") expect(renamed.props.title).toBe("After");
		},
	);

	test("moves the root of a catalog and renames it in the same update", async () => {
		const catalog = await workspace().getContextlessCatalog("nested");
		const ctx = await app.contextFactory.fromWeb({ language: "en" });
		await catalog.updateProps(
			{ title: "Moved", url: "nested-renamed", docroot: "docs" },
			app.resourceUpdaterFactory.withContext(ctx),
		);

		expect(workspace().getAllCatalogs().has("nested")).toBe(false);
		const renamed = await workspace().getContextlessCatalog("nested-renamed");
		expect(renamed.getRootCategoryPath().value).toBe("nested-renamed/docs");
		expect(renamed.findItemByItemPath(new Path("nested-renamed/docs/page.md"))).toBeDefined();
		expect(renamed.props.title).toBe("Moved");
		expect(catalog.name).toBe("nested-renamed");
	});
});
