/**
 * @jest-environment node
 */

import type { CommandTree } from "@app/commands";
import {
	articleMd,
	createSandbox,
	docRoot,
	PortalContext,
	PortalUser,
	resetServerApp,
	startServerApp,
} from "@app/test/serverAccess";
import type Query from "@core/Api/Query";
import type User from "@ext/security/logic/User/User";

describe("article/features/getLinkItems", () => {
	let sandbox: ReturnType<typeof createSandbox>;
	let commands: CommandTree;
	const reader = new PortalUser({ catalogs: { docs: ["ReadCatalogContent"], notes: ["ReadCatalogContent"] } });
	const sectionReader = new PortalUser({ catalogs: { P: ["readers"] } });

	const linkItems = async (user: User, query: Query) => {
		const command = commands.article.features.getLinkItems;
		return command.do(command.params(new PortalContext({ user }), query, undefined));
	};
	const titles = async (user: User, query: Query) => (await linkItems(user, query)).map((item) => item.title);

	beforeAll(async () => {
		sandbox = createSandbox({
			"docs/.doc-root.yaml": docRoot("docs"),
			"docs/start.md": articleMd("Start"),
			"docs/guide/_index.md": articleMd("Guide"),
			"docs/guide/links.md": articleMd("Links"),
			"docs/.gramax/fragments/note.md": articleMd("Note"),
			"notes/.doc-root.yaml": docRoot("notes"),
			"notes/today.md": articleMd("Today"),
			"P/.doc-root.yaml": docRoot("P"),
			"P/open/_index.md": "---\ntitle: Open\nprivate:\n  - readers\n---\n",
			"P/open/page.md": articleMd("P page"),
			"P/closed/_index.md": "---\ntitle: Closed\nprivate:\n  - writers\n---\n",
			"P/closed/secret.md": articleMd("P secret"),
		});
		({ commands } = await startServerApp(sandbox.root));
	});

	afterAll(() => {
		resetServerApp();
		sandbox.dispose();
	});

	test("lists the articles of the chosen catalog when there is no current catalog, as on the home page", async () => {
		const items = await linkItems(reader, { catalogName: "docs" });

		expect(items.map((item) => item.title)).toEqual(["Start", "Guide", "Links"]);
		expect(items.some((item) => item.isCurrent)).toBe(false);
	});

	test("lists the same articles from an article of another catalog", async () => {
		expect(
			await titles(reader, { catalogName: "docs", currentCatalogName: "notes", path: "notes/today.md" }),
		).toEqual(["Start", "Guide", "Links"]);
	});

	test("finds a fragment through the catalog it is edited in, and lists nothing without that catalog", async () => {
		const fragment = { catalogName: "docs", path: "note", providerType: "fragment" };

		expect(await titles(reader, { ...fragment, currentCatalogName: "docs" })).toEqual(["Start", "Guide", "Links"]);
		expect(await titles(reader, fragment)).toEqual([]);
	});

	test("does not list the articles of a section the reader cannot read", async () => {
		const listed = await titles(sectionReader, { catalogName: "P" });

		expect(listed).toEqual(expect.arrayContaining(["Open", "P page"]));
		expect(listed).not.toEqual(expect.arrayContaining(["P secret"]));
	});
});
