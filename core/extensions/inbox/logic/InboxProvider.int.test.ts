import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import getApp from "@app/node/app";
import type Application from "@app/types/Application";
import type Context from "@core/Context/Context";
import type { Catalog } from "@core/FileStructue/Catalog/Catalog";
import User from "@ext/security/logic/User/User";

let root: string;
let app: Application;
let ctx: Context;
let catalog: Catalog;

const MINE = "mine@gram.ax";

const note = (title: string, author?: string) =>
	[
		"---",
		`title: ${title}`,
		...(author ? [`author: ${author}`] : []),
		"date: 2026-10-01T09:00:00.000Z",
		"---",
		"",
		`Body of ${title}.`,
		"",
	].join("\n");

const items = (filterUserMail?: string) =>
	catalog.customProviders.inboxProvider.getInboxItems(filterUserMail, app.parser, app.parserContextFactory, ctx);

describe("The inbox of a catalog", () => {
	beforeAll(async () => {
		root = mkdtempSync(join(tmpdir(), "gx-inbox-author-"));
		for (const [path, content] of [
			["docs/.doc-root.yaml", "title: Docs\n"],
			["docs/.gramax/inbox/signed.md", note("Signed", `Mine <${MINE}>`)],
			["docs/.gramax/inbox/unsigned.md", note("Unsigned")],
		]) {
			mkdirSync(dirname(join(root, path)), { recursive: true });
			writeFileSync(join(root, path), content);
		}
		process.env.ROOT_PATH = root;
		delete global.app;
		app = await getApp();
		ctx = { ...(await app.contextFactory.fromWeb({ language: "ru" })), user: new User() };
		catalog = await app.wm.current().getContextlessCatalog("docs");
	}, 60_000);

	afterAll(() => {
		rmSync(root, { recursive: true, force: true });
		delete global.app;
	});

	// Nothing says a note must name its author, and one that does not took the whole panel down with
	// it: the list is built by reading the author of every note in it.
	test("lists a note that names no author", async () => {
		expect((await items()).map((item) => item.title).sort()).toEqual(["Signed", "Unsigned"]);
	});

	test("keeps a note out of another author's list without reading its author twice", async () => {
		expect((await items(MINE)).map((item) => item.title)).toEqual(["Signed"]);
	});

	// Someone else wrote the note, the pull left a conflict in it, and the answer is mine to give:
	// a filter that hides it leaves the catalog unpublishable with nothing on screen to explain why.
	test("keeps a conflicted note in the list of an author who did not write it", async () => {
		const path = ".gramax/inbox/signed.md";
		jest.spyOn(catalog.repo, "conflictManifest", "get").mockReturnValue({
			read: async () => ({
				files: { [path]: { path, properties: [], unresolvedCount: 1 } },
				moves: {},
				operations: {},
			}),
		} as never);

		const listed = await items("someone.else@gram.ax");

		expect(listed.map((item) => ({ conflict: item.hasConflict, title: item.title }))).toEqual([
			{ conflict: true, title: "Signed" },
		]);
	});

	test("offers only the authors it actually knows", async () => {
		expect(await catalog.customProviders.inboxProvider.getInboxUsers()).toEqual([MINE]);
	});
});
