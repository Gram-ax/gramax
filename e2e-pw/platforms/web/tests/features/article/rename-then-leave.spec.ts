import { expect } from "@playwright/test";
import { navItem } from "@utils/catalogTree";
import { catalogTest } from "@web/fixtures/catalog.fixture";

// Text typed right after the title is saved by a write that waits for the rename to answer. The
// author may leave the article before it does; the write still has to reach the renamed file.

catalogTest.use({
	startUrl: "/leave-rename/start",
	files: {
		"leave-rename": {
			"doc-root.yml": "title: Leave\n",
			"start.md": "---\ntitle: Start\n---\n\nstub",
		},
	},
});

const RENAME_RESPONSE_DELAY = 3000;

const delayRenameResponse = (delay: number) => {
	const w = window as unknown as {
		commands: Record<string, Record<string, { do: (params: unknown) => Promise<unknown> }>>;
	};
	const cmd = w.commands.item!.updateProps!;
	const original = cmd.do.bind(cmd);
	cmd.do = async (params: unknown) => {
		const result = await original(params);
		await new Promise((resolve) => setTimeout(resolve, delay));
		return result;
	};
};

catalogTest(
	"text typed before leaving the article reaches the renamed file",
	async ({ basePage, sharedPage, catalogPage }) => {
		await basePage.waitForLoad();
		await sharedPage.evaluate(delayRenameResponse, RENAME_RESPONSE_DELAY);

		await catalogPage.createRootArticle();

		await sharedPage.keyboard.type("Alpha");
		await sharedPage.keyboard.press("Enter");
		await sharedPage.keyboard.type("left behind");

		// Leaving at once, with the body write still only armed: closing the editor writes it out, and
		// that write waits for the stuck rename the same way a fired one would.
		await navItem(sharedPage, "Start").click();
		await expect(sharedPage).toHaveURL(/\/start/);

		// The tree follows the rename once it lands; the renamed article then holds the text.
		await expect(navItem(sharedPage, "Alpha")).toBeVisible();
		await navItem(sharedPage, "Alpha").click();
		await expect(sharedPage).toHaveURL(/\/alpha/);
		await expect.poll(async () => (await catalogPage.currentArticleContent()).md).toContain("left behind");
	},
);
