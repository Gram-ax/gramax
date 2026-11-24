import { expect, type Page } from "@playwright/test";
import { md } from "@utils/utils";
import { editorTest } from "@web/fixtures/editor.fixture";

editorTest.describe("Tabs", () => {
	editorTest("create tabs", async ({ editor, sharedPage }) => {
		await editorTest.step("create first tab", async () => {
			await editor.clickToolbar("semiBlocks");
			await sharedPage.getByRole("menuitemradio", { name: "Tab" }).click();
			await editor.type("first");
			await editor.assertMarkdown(
				md`
			<tabs>
			  <tab name="Tab">
			    first
			  </tab>
			</tabs>
		`,
				{ ignoreTabs: true },
			);
		});

		await editorTest.step("create second tab", async () => {
			await sharedPage.locator('[data-qa="qa-add-tab"]').click();
			await editor.type("second");
			await editor.assertMarkdown(
				md`
			<tabs>
			  <tab name="Tab">
			    first
			  </tab>
			  <tab name="Tab">
			    second
			  </tab>
			</tabs>
		`,
				{ ignoreTabs: true },
			);
		});
	});

	editorTest("delete tab content", async ({ editor }) => {
		await editor.setMarkdown(md`
			<tabs>

			<tab name="First">

			doomed(*)

			</tab>

			<tab name="Second">

			kept

			</tab>

			</tabs>
		`);
		await editor.press("ControlOrMeta+Shift+ArrowLeft Backspace");
		await editor.assertMarkdown(md`
			<tabs>
			  <tab name="First">
			  </tab>
			  <tab name="Second">
			    kept
			  </tab>
			</tabs>
		`);
	});

	editorTest(
		"Ctrl+Backspace at the start of a note in a tab unwraps the note and keeps the tab",
		async ({ editor }) => {
			await editor.setMarkdown(md`
			<tabs>

			<tab name="Tab">

			<note>

			(*)some content

			</note>

			</tab>

			</tabs>
		`);
			await editor.press("ControlOrMeta+Backspace");
			await editor.assertMarkdown(md`
			<tabs>
			  <tab name="Tab">
			    some content
			  </tab>
			</tabs>
		`);
		},
	);

	editorTest("delete paragraph inside tab stays deleted", async ({ editor, sharedPage }) => {
		const remaining = md`
			<tabs>
			  <tab name="First">
			    keep
			  </tab>
			  <tab name="Second">
			    other
			  </tab>
			</tabs>
		`;
		await editor.setMarkdown(md`
			<tabs>

			<tab name="First">

			keep

			drop me

			</tab>

			<tab name="Second">

			other

			</tab>

			</tabs>
		`);
		await editor.body.getByText("drop me", { exact: true }).click({ clickCount: 3 });
		await editor.press("Backspace Backspace");
		await editor.assertMarkdown(remaining, { ignoreTabs: true });

		await sharedPage.reload();

		await expect(editor.body.getByText("keep", { exact: true })).toBeVisible();
		await editor.assertMarkdown(remaining, { ignoreTabs: true });
	});

	editorTest("delete tabs", async ({ editor, sharedPage }) => {
		await editor.clickToolbar("semiBlocks");
		await sharedPage.getByRole("menuitemradio", { name: "Tab" }).click();
		await sharedPage.locator('[data-qa="qa-delete-tabs"]').click();
		await editor.assertMarkdown("");
	});

	editorTest("create list in tab", async ({ editor }) => {
		await editor.setMarkdown(md`
			<tabs>

			<tab name="Tab">

			(*)

			</tab>

			</tabs>
		`);
		await editor.press("ControlOrMeta+Shift+8");
		await editor.type("text");
		await editor.assertMarkdownContains("- text");
	});

	editorTest("paste html tabs", async ({ editor }) => {
		await editor.pasteHtml(`
   <meta charset='utf-8'>
      <div xmlns="http://www.w3.org/1999/xhtml">
        <p>test start</p>
        <tabs-react-component childattrs="[{&quot;name&quot;:&quot;test1&quot;,&quot;idx&quot;:0},{&quot;name&quot;:&quot;test2&quot;,&quot;idx&quot;:1},{&quot;name&quot;:&quot;test3&quot;,&quot;idx&quot;:2}]">
          <tab-react-component name="Вкладка" idx="0"><p>1</p></tab-react-component>
          <tab-react-component name="Вкладка" idx="1"><p>2</p></tab-react-component>
          <tab-react-component name="Вкладка" idx="2"><p>3</p></tab-react-component>
        </tabs-react-component>
        <p>test end</p>
      </div>
`);
		await editor.assertMarkdown(
			md`
		test start

		<tabs>
		  <tab name="test1">
		    1
		  </tab>
		  <tab name="test2">
		    2
		  </tab>
		  <tab name="test3">
		    3
		  </tab>
		</tabs>

		test end
	`,
			{ ignoreTabs: true },
		);
		await editor.assertMarkdownContains("</tabs>");
	});

	editorTest("backspace after tabs", async ({ editor }) => {
		await editor.setMarkdown(md`
			<tabs>

			<tab name="Tab">

			123

			</tab>

			</tabs>

			(*)text
		`);
		await editor.press("Backspace");
		await editor.assertMarkdown(md`
			<tabs>
			  <tab name="Tab">
			    123

			    text
			  </tab>
			</tabs>
		`);
	});
});

const rememberTabTest = editorTest.extend({
	files: {
		editor: {
			"untitled.md": "",
			"doc-root.yml": md`
				syntax: xml
			`,
			"other.md": md`
				---
				title: Other Article
				---

				Other text.
			`,
		},
	},
});

rememberTabTest.describe("Tabs memory", () => {
	rememberTabTest("remembers active tab after leaving article", async ({ editor, catalogPage }) => {
		await editor.setMarkdown(md`
			<tabs>

			<tab name="First">

			first body

			</tab>

			<tab name="Second">

			second body

			</tab>

			</tabs>
		`);
		await editor.forceSave();

		const tabs = catalogPage.raw.locator('[data-component="tabs"]');
		await tabs.locator(".case", { hasText: "Second" }).click();
		await expect(tabs).toHaveAttribute("data-active-tab", "1");
		await expect(tabs.getByText("second body", { exact: true })).toBeVisible();

		await catalogPage.navItem("Other Article").click();
		await expect(catalogPage.raw.getByText("Other text.", { exact: true })).toBeVisible();
		await catalogPage.raw.goBack();

		await expect(tabs).toBeVisible();
		await expect(tabs).toHaveAttribute("data-active-tab", "1");
		await expect(tabs.locator(".case", { hasText: "Second" })).toHaveClass(/active/);
		await expect(tabs.getByText("second body", { exact: true })).toBeVisible();
		await expect(tabs.getByText("first body", { exact: true })).toBeHidden();
	});

	rememberTabTest(
		"keeps a block inserted above apart from the existing one",
		async ({ editor, catalogPage, sharedPage }) => {
			await editor.setMarkdown(md`
			(*)

			<tabs>

			<tab name="First">

			first body

			</tab>

			<tab name="Second">

			second body

			</tab>

			</tabs>
		`);

			await editor.clickToolbar("semiBlocks");
			await sharedPage.getByRole("menuitemradio", { name: "Tab" }).click();
			await editor.type("inserted body");

			const tabs = catalogPage.raw.locator('[data-component="tabs"]');
			await expect(tabs).toHaveCount(2);
			const inserted = tabs.nth(0);
			const existing = tabs.nth(1);
			await expect(inserted.getByText("inserted body", { exact: true })).toBeVisible();
			await expect(inserted).toHaveAttribute("data-tabs-key", /#0$/);
			await expect(existing).toHaveAttribute("data-tabs-key", /#1$/);

			await existing.locator(".case", { hasText: "Second" }).click();
			await expect(existing).toHaveAttribute("data-active-tab", "1");
			await expect(inserted).toHaveAttribute("data-active-tab", "0");
		},
	);
});

const ANCHOR_ID = "target-anchor";

const anchorMarkdown = (withLink: boolean) => {
	const filler = Array.from({ length: 40 }, (_, i) => `filler ${i}`);
	const link = withLink ? "[к заголовку](untitled.md#target-anchor)" : "first body";

	return [
		...filler.flatMap((line) => [line, ""]),
		"<tabs>",
		"",
		'<tab name="First">',
		"",
		link,
		"",
		"</tab>",
		"",
		'<tab name="Second">',
		"",
		"## Target heading {#target-anchor}",
		"",
		"second body",
		"",
		"</tab>",
		"",
		"</tabs>",
	].join("\n");
};

rememberTabTest.describe("Tabs anchors", () => {
	rememberTabTest("opens tab of anchor from address", async ({ editor, catalogPage, sharedPage }) => {
		await editor.setMarkdown(anchorMarkdown(false));
		await editor.forceSave();

		const articleUrl = sharedPage.url().split("#")[0];
		await sharedPage.goto("about:blank");
		await sharedPage.goto(`${articleUrl}#${ANCHOR_ID}`);

		const tabs = catalogPage.raw.locator('[data-component="tabs"]');
		await expect(tabs).toHaveAttribute("data-active-tab", "1");
		await expect(catalogPage.raw.locator(`#${ANCHOR_ID}`)).toBeInViewport();
	});

	rememberTabTest("opens tab of in-article anchor link", async ({ editor, catalogPage }) => {
		await editor.setMarkdown(anchorMarkdown(true));
		await editor.forceSave();

		const tabs = catalogPage.raw.locator('[data-component="tabs"]');
		await expect(tabs).toHaveAttribute("data-active-tab", "0");
		await tabs.getByRole("link", { name: "к заголовку" }).click();
		await catalogPage.raw.locator('[role="link-toolbar"] a').click();

		await expect(tabs).toHaveAttribute("data-active-tab", "1");
		await expect(catalogPage.raw.locator(`#${ANCHOR_ID}`)).toBeInViewport();
	});
});

const tocMarkdown = md`
	## Intro heading

	<tabs>

	<tab name="First">

	## First tab heading

	first body

	</tab>

	<tab name="Second">

	## Second tab heading

	second body

	</tab>

	</tabs>
`;

const tocLinks = async (page: Page) => {
	const toc = page.getByTestId("table-of-contents").filter({ visible: true });
	if ((await toc.count()) === 0) await page.getByRole("button", { name: "In the article", exact: true }).click();
	await expect(toc).toBeVisible();
	return toc.getByRole("link");
};

const expectTocFollowsActiveTab = async (page: Page) => {
	await expect(await tocLinks(page)).toHaveText(["Intro heading", "First tab heading"]);

	await page.locator('[data-component="tabs"]').locator(".case", { hasText: "Second" }).click();

	await expect(await tocLinks(page)).toHaveText(["Intro heading", "Second tab heading"]);
};

editorTest.describe("Tabs table of contents", () => {
	editorTest("toc follows active tab in the editor", async ({ editor, sharedPage }) => {
		await editor.setMarkdown(tocMarkdown);

		await expectTocFollowsActiveTab(sharedPage);
	});

	editorTest("toc follows active tab in read mode", async ({ editor, sharedPage, catalogPage }) => {
		await editor.setMarkdown(tocMarkdown);
		await editor.forceSave();
		await sharedPage.evaluate(async () => {
			const app = await window.app;
			app.conf.isReadOnly = true;
			await window.refreshPage();
		});
		try {
			await catalogPage.waitForLoad();
			await expect(editor.body).toHaveCount(0);
			await expectTocFollowsActiveTab(sharedPage);
		} finally {
			await sharedPage.evaluate(async () => {
				const app = await window.app;
				app.conf.isReadOnly = false;
				await window.refreshPage();
			});
		}
	});

	editorTest("toc hidden for article without headings", async ({ editor, sharedPage }) => {
		await editor.setMarkdown("## Only heading\n\nbody");
		await expect(await tocLinks(sharedPage)).toHaveText(["Only heading"]);

		await editor.setMarkdown("body without headings");
		await editor.forceSave();
		await sharedPage.reload();

		await expect(editor.body.getByText("body without headings", { exact: true })).toBeVisible();
		await expect(sharedPage.getByTestId("table-of-contents")).toHaveCount(0);
		await expect(sharedPage.getByRole("button", { name: "In the article", exact: true })).toHaveCount(0);
	});
});

type TocPresence = "no-sidebar" | "toc" | "skeleton" | "none";

const TOC_PROBE_KEY = "toc-presence-probe";

const recordTocPresence = (probeKey: string | null) => {
	if (probeKey && sessionStorage.getItem(probeKey) !== "1") return;
	const states: string[] = [];
	const read = () => {
		const sidebar = document.querySelector(".article-right-sidebar");
		const state = !sidebar
			? "no-sidebar"
			: sidebar.querySelector('[data-testid="table-of-contents"]')
				? "toc"
				: sidebar.querySelector('[data-testid="table-of-contents-skeleton"]')
					? "skeleton"
					: "none";
		if (states[states.length - 1] !== state) states.push(state);
	};
	new MutationObserver(read).observe(document, { childList: true, subtree: true });
	read();
	(window as unknown as { tocPresence: string[] }).tocPresence = states;
};

const recordedTocPresence = (page: Page) =>
	page.evaluate(() => (window as unknown as { tocPresence: TocPresence[] }).tocPresence);

const expectTocNeverDisappears = (states: TocPresence[]) => {
	const timeline = states.join(" > ");
	expect(states, timeline).not.toContain("none");
	expect(states.at(-1), timeline).toBe("toc");
};

const tocLoadTest = editorTest.extend({
	files: {
		editor: {
			"untitled.md": "",
			"headings.md": md`
				---
				title: Headings Article
				---

				## Alpha heading

				alpha body

				## Beta heading

				beta body
			`,
			"other.md": md`
				---
				title: Other Article
				---

				## Other heading

				other body
			`,
		},
	},
});

tocLoadTest.describe("Table of contents loading", () => {
	tocLoadTest("toc stays shown when switching to an article with headings", async ({ catalogPage, sharedPage }) => {
		await catalogPage.navItem("Other Article").click();
		await expect(await tocLinks(sharedPage)).toHaveText(["Other heading"]);
		await sharedPage.evaluate(recordTocPresence, null);

		await catalogPage.navItem("Headings Article").click();

		await expect(sharedPage.getByText("alpha body", { exact: true })).toBeVisible();
		await expect(await tocLinks(sharedPage)).toHaveText(["Alpha heading", "Beta heading"]);
		expectTocNeverDisappears(await recordedTocPresence(sharedPage));
	});

	tocLoadTest("toc stays shown on a cold open of an article with headings", async ({ catalogPage, sharedPage }) => {
		await catalogPage.navItem("Headings Article").click();
		await expect(sharedPage.getByText("alpha body", { exact: true })).toBeVisible();

		await sharedPage.addInitScript(recordTocPresence, TOC_PROBE_KEY);
		await sharedPage.evaluate((key) => sessionStorage.setItem(key, "1"), TOC_PROBE_KEY);
		try {
			await sharedPage.reload();
			await catalogPage.waitForLoad();
			await expect(sharedPage.getByText("alpha body", { exact: true })).toBeVisible();
			await expect(await tocLinks(sharedPage)).toHaveText(["Alpha heading", "Beta heading"]);
			expectTocNeverDisappears(await recordedTocPresence(sharedPage));
		} finally {
			await sharedPage.evaluate((key) => sessionStorage.removeItem(key), TOC_PROBE_KEY);
		}
	});
});
