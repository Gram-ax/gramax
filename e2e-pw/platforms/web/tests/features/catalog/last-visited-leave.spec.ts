import { expect, type Page } from "@playwright/test";
import type BaseSharedPage from "@shared-pom/page";
import { navItem } from "@utils/catalogTree";
import { catalogTest } from "@web/fixtures/catalog.fixture";
import { ArticleEditorPom } from "@web/pom/editor.pom";
import { openAgentSkills } from "../agent/agent.fixture";

// The catalog card leads to the article its reader was last shown. A page read again on the way out of
// it races the read of the next page: it must not take the card back, and leaving must not cause one —
// not through the navigation alone, and not with a template, a skill or a fragment open in place of the
// article. The race is won or lost by milliseconds, so reads of the page being left are slowed down
// here: they start on time and land last, on every run, not only when the page is heavy.

type Reads = { started: number; landed: number };

const slowDownReadsOf = (page: Page, pathEnd: string) =>
	page.evaluate((pathEnd) => {
		type Read = (props: { path: string }) => Promise<unknown>;
		const w = window as unknown as { commands: { page: { getPageData: { do: Read } } }; slowReads: Reads };
		const command = w.commands.page.getPageData;
		const read = command.do.bind(command) as Read;
		const reads: Reads = { started: 0, landed: 0 };
		w.slowReads = reads;
		command.do = async (props) => {
			if (!props.path?.endsWith(pathEnd)) return read(props);
			reads.started++;
			await new Promise((resolve) => setTimeout(resolve, 300));
			try {
				return await read(props);
			} finally {
				reads.landed++;
			}
		};
	}, pathEnd);

const slowReads = (page: Page) => page.evaluate(() => ({ ...(window as unknown as { slowReads: Reads }).slowReads }));

const slowReadsLanded = (page: Page) =>
	expect.poll(async () => ((reads) => reads.started - reads.landed)(await slowReads(page))).toBe(0);

const leaveFirstForSecond = async (basePage: BaseSharedPage, page: Page) => {
	await slowDownReadsOf(page, "/card-leave/first");

	await navItem(page, "Second").click();
	await expect(page.getByText("second body")).toBeVisible();
	await slowReadsLanded(page);
	expect((await slowReads(page)).started, "the page being left is not read again").toBe(0);

	await basePage.navigate("/");
	await expect(page.getByRole("link", { name: "Card Leave" })).toHaveAttribute("href", /\/card-leave\/second$/);
};

catalogTest.use({
	startUrl: "/card-leave/first",
	files: {
		"card-leave": {
			"doc-root.yml": "title: Card Leave\n",
			"first.md": "---\ntitle: First\norder: 1\n---\n\nfirst body",
			"second.md": "---\ntitle: Second\norder: 2\n---\n\nsecond body",
			".gramax": {
				templates: { "leave.md": "---\ntitle: Leave Template\n---\n\ntemplate body" },
				agent: { skills: { "leave.md": "---\ntitle: Leave Skill\n---\n\nskill body" } },
				fragments: { "leave.md": "---\ntitle: Leave Fragment\n---\n\nfragment body" },
			},
		},
	},
});

catalogTest.describe("Catalog card after leaving an article", () => {
	catalogTest(
		"leaving an article through the navigation puts the card on the next one",
		async ({ basePage, sharedPage }) => {
			await expect(sharedPage.getByText("first body")).toBeVisible();
			await leaveFirstForSecond(basePage, sharedPage);
		},
	);

	catalogTest("creating an article puts the card on the new one", async ({ basePage, catalogPage, sharedPage }) => {
		await expect(sharedPage.getByText("first body")).toBeVisible();
		await slowDownReadsOf(sharedPage, "/card-leave/first");

		await catalogPage.createRootArticle();
		await slowReadsLanded(sharedPage);
		expect((await slowReads(sharedPage)).started, "the page being left is not read again").toBe(0);

		await basePage.navigate("/");
		await expect(sharedPage.getByRole("link", { name: "Card Leave" })).toHaveAttribute(
			"href",
			/\/card-leave\/untitled$/,
		);
	});

	catalogTest(
		"leaving an article with a template open puts the card on the next one",
		async ({ basePage, sharedPage }) => {
			await expect(sharedPage.getByText("first body")).toBeVisible();
			await sharedPage.getByTestId("article-templates").click();
			await sharedPage.getByRole("menuitem", { name: "Manage templates" }).click();
			await sharedPage.getByRole("dialog", { name: "Templates" }).getByText("Leave Template").click();
			await expect(sharedPage.getByText("first body")).toBeHidden();

			await leaveFirstForSecond(basePage, sharedPage);
		},
	);

	catalogTest(
		"leaving an article with an agent skill open puts the card on the next one",
		async ({ basePage, sharedPage }) => {
			await expect(sharedPage.getByText("first body")).toBeVisible();
			await openAgentSkills(sharedPage);
			await sharedPage.getByRole("dialog", { name: "Skills" }).getByText("Leave Skill").click();
			await expect(sharedPage.getByText("first body")).toBeHidden();

			await leaveFirstForSecond(basePage, sharedPage);
		},
	);

	catalogTest(
		"leaving an article with a fragment open puts the card on the next one",
		async ({ basePage, catalogPage, sharedPage }) => {
			await expect(sharedPage.getByText("first body")).toBeVisible();
			await new ArticleEditorPom(catalogPage).clickToolbar("semiBlocks");
			await sharedPage.getByRole("menuitem", { name: "Fragments" }).hover();
			await sharedPage.getByRole("menuitem", { name: "Manage fragments" }).click();
			await sharedPage.getByRole("dialog", { name: "Fragments" }).getByText("Leave Fragment").click();
			await expect(sharedPage.getByText("first body")).toBeHidden();

			await leaveFirstForSecond(basePage, sharedPage);
		},
	);
});
