import type { MaterialUsageItem } from "@gramax/core/extensions/serach/Searcher";
import { expect, type Page } from "@playwright/test";
import { editorTest } from "@web/fixtures/editor.fixture";
import type { ArticleEditorPom } from "@web/pom/editor.pom";

editorTest.use({
	firstEnter: false,
	files: {
		editor: {
			"doc-root.yml": "title: Usage catalog\nsyntax: xml\n",
			"untitled.md": "# Start\n\nStart article\n",
			"consumer.md": '# Consumer\n\n<fragment id="present" />\n',
			"template-consumer.md": "---\ntitle: Whole template consumer\ntemplate: whole-template\n---\n",
			"note-consumer.md":
				'# Note consumer\n\n<note title="Hidden note" collapsed="true">\n\n<fragment id="present" />\n\n</note>\n',
			"tabs-consumer.md":
				'# Tabs consumer\n\n<tabs>\n<tab name="First">\nVisible\n</tab>\n<tab name="Outer target">\n<tabs>\n<tab name="Inner first">\nOther\n</tab>\n<tab name="Inner target">\n<fragment id="present" />\n</tab>\n</tabs>\n</tab>\n</tabs>\n',
			".gramax": {
				fragments: { "present.md": "---\ntitle: Present\n---\n\nUsage fragment body\n" },
				templates: {
					"whole-template.md":
						"---\ntitle: Whole template\n---\n\nFirst template block\n\n## Template section\n\nLast template block\n",
				},
			},
		},
	},
});

editorTest("highlights the entire template body from a confirmed usage link", async ({ editor, sharedPage }) => {
	const navigation = await sharedPage.evaluate(async () => {
		const app = await window.app!;
		const commands = await window.debug.commands();
		const workspacePath = app.wm.current().path();
		const { iterator } = await commands.elements.fragment.getMaterialUsages.do({
			request: {
				selectionReference: { kind: "template", id: "whole-template", lookedUpIn: "editor" },
				workspacePath,
				coverage: { type: "catalog", catalogName: "editor" },
			},
			ctx: await app.contextFactory.fromWeb({ language: "en" }),
		});
		let usage: MaterialUsageItem | undefined;
		for await (const line of iterator) {
			const event = JSON.parse(line);
			if (event.type === "catalog")
				usage = event.items.find((item) => item.article.title === "Whole template consumer") ?? usage;
		}
		if (!usage) throw new Error("The template consumer is missing from usages");
		const url = new URL(`/${usage.article.pathname.replace(/^\//, "")}`, document.URL);
		url.searchParams.set("materialUsage", JSON.stringify({ ...usage.target, workspacePath }));
		return url.href;
	});
	const highlighted = () =>
		editor.body.evaluate((root) => {
			const style = document.getElementById("material-usage-highlight-style") as HTMLStyleElement;
			const selector = (style?.sheet?.cssRules[0] as CSSStyleRule)?.selectorText;
			const blocks = Array.from(root.children).slice(1);
			return (
				!!selector &&
				blocks.length >= 3 &&
				blocks.every((block) => block.matches(selector)) &&
				!root.firstElementChild.matches(selector)
			);
		});
	for (let attempt = 0; attempt < 2; attempt++) {
		await sharedPage.goto(navigation);
		await expect(editor.body.getByText("First template block", { exact: true })).toBeVisible();
		await expect(editor.body.getByRole("heading", { name: "Template section", exact: true })).toBeVisible();
		await expect(editor.body.getByText("Last template block", { exact: true })).toBeVisible();
		await expect.poll(highlighted).toBe(true);
		await expect.poll(highlighted).toBe(false);
	}
});

editorTest("opens a catalog usage through the shared cache", async ({ editor, sharedPage }) => {
	await sharedPage.evaluate(async () => {
		const command = (await window.debug.commands()).elements.fragment.getMaterialUsages;
		const execute = command.do.bind(command);
		let gated = false;
		Reflect.set(window, "usageStreamRequests", 0);
		command.do = async (args) => {
			Reflect.set(window, "usageStreamRequests", Reflect.get(window, "usageStreamRequests") + 1);
			const result = await execute(args);
			const iterator = async function* () {
				for await (const line of result.iterator) {
					if (!gated && JSON.parse(line).type === "catalog") {
						gated = true;
						const proceed = new Promise<void>((resolve) =>
							Reflect.set(window, "finishUsageCoverage", resolve),
						);
						yield line;
						await proceed;
					} else yield line;
				}
			};
			return { ...result, iterator: iterator() };
		};
	});
	await editor.clickToolbar("semiBlocks");
	await sharedPage.getByRole("menuitem", { name: "Fragments", exact: true }).hover();
	await sharedPage.getByRole("menuitem", { name: "Manage fragments" }).click();
	const panel = sharedPage.getByRole("dialog", { name: "Fragments", exact: true });
	const usageMenu = sharedPage.getByRole("menu", { name: "View usage", exact: true });
	const usageLink = usageMenu.getByRole("menuitem", { name: "Consumer", exact: true });
	await expect(panel.getByText("Present", { exact: true })).toBeVisible();
	await sharedPage.setViewportSize({ width: 375, height: 700 });
	await panel.getByRole("button", { name: "Actions", exact: true }).press("Enter");
	await sharedPage.getByRole("menuitem", { name: "View usage" }).press("ArrowRight");
	try {
		await expect(usageLink).toBeVisible();
		await expect(usageMenu).toHaveAttribute("aria-busy", "true");
		expect(await sharedPage.evaluate(() => Reflect.get(window, "usageStreamRequests"))).toBe(1);
	} finally {
		await sharedPage.evaluate(() => Reflect.get(window, "finishUsageCoverage")?.());
	}
	await expect(usageMenu).toHaveAttribute("aria-busy", "false");
	await expect(usageMenu).toBeInViewport({ ratio: 1 });
	const streamEvents = await sharedPage.evaluate(async () => {
		const app = await window.app!;
		const commands = await window.debug.commands();
		const command = Reflect.get(commands.elements.fragment, "getMaterialUsages");
		if (!command) return null;
		const { iterator } = await command.do({
			request: {
				material: { kind: "fragment", owner: "editor", path: "editor/.gramax/fragments/present.md" },
				selectionReference: { kind: "fragment", id: "present", lookedUpIn: "editor" },
				workspacePath: app.wm.current().path(),
				coverage: { type: "catalog", catalogName: "editor" },
			},
			ctx: await app.contextFactory.fromWeb({ language: "en" }),
		});
		const events = [];
		for await (const line of iterator) events.push(JSON.parse(line));
		return events;
	});
	expect(streamEvents).toEqual([
		expect.objectContaining({
			type: "catalog",
			items: expect.arrayContaining([
				expect.objectContaining({ article: expect.objectContaining({ title: "Consumer" }) }),
			]),
		}),
		{ type: "complete", failedCatalogs: [] },
	]);
	const usages = await sharedPage.evaluate(async () => {
		const app = await window.app!;
		const commands = await window.debug.commands();
		return commands.elements.fragment.getArticlesWithFragment.do({
			catalogName: "editor",
			fragmentId: "present",
			ctx: await app.contextFactory.fromWeb({ language: "en" }),
		});
	});
	expect(usages).toEqual(
		expect.arrayContaining([
			expect.objectContaining({
				title: "Consumer",
				pathname: expect.stringContaining("/consumer"),
				target: expect.objectContaining({
					material: { kind: "fragment", owner: "editor", path: "editor/.gramax/fragments/present.md" },
				}),
			}),
		]),
	);
	expect(usages).toHaveLength(3);
	await usageLink.click();
	await expect(sharedPage).toHaveURL(/\/consumer(?:\?|$)/);
	const fragment = editor.body.getByText("Usage fragment body", { exact: true });
	await expect(fragment).toBeVisible();
	await expect
		.poll(() => fragment.evaluate((node) => Boolean(node.closest('[data-material-usage-highlight="true"]'))))
		.toBe(true);
	await sharedPage.setViewportSize({ width: 1280, height: 720 });
	await panel.getByRole("button", { name: "Close", exact: true }).click();
	await expect(panel).toBeHidden();
	await editor.clickToolbar("semiBlocks");
	await sharedPage.getByRole("menuitem", { name: "Fragments", exact: true }).hover();
	await sharedPage.getByRole("menuitem", { name: "Manage fragments" }).click();
	await expect(panel.getByText("Present", { exact: true })).toBeVisible();
	await panel.getByRole("button", { name: "Actions", exact: true }).click();
	await sharedPage.getByRole("menuitem", { name: "View usage" }).click();
	await expect(usageLink).toBeVisible();
	await usageLink.click();
	await expect
		.poll(() => fragment.evaluate((node) => Boolean(node.closest('[data-material-usage-highlight="true"]'))))
		.toBe(true);
});

const openUsageMenu = async (editor: ArticleEditorPom, page: Page, article = "Consumer") => {
	await editor.clickToolbar("semiBlocks");
	await page.getByRole("menuitem", { name: "Fragments", exact: true }).hover();
	await page.getByRole("menuitem", { name: "Manage fragments" }).click();
	const panel = page.getByRole("dialog", { name: "Fragments", exact: true });
	await expect(panel.getByText("Present", { exact: true })).toBeVisible();
	await panel.getByRole("button", { name: "Actions", exact: true }).click();
	await page.getByRole("menuitem", { name: "View usage" }).click();
	return page
		.getByRole("menu", { name: "View usage", exact: true })
		.getByRole("menuitem", { name: article, exact: true });
};

for (const [name, article] of [
	["a collapsed note", "Note consumer"],
	["nested inactive tabs", "Tabs consumer"],
]) {
	editorTest(`reveals a usage in ${name} and repeats with reduced motion`, async ({ editor, sharedPage }) => {
		await sharedPage.emulateMedia({ reducedMotion: "reduce" });
		const usage = await openUsageMenu(editor, sharedPage, article);
		await usage.press("Enter");
		const fragment = editor.body.getByText("Usage fragment body", { exact: true });
		await expect(fragment).toBeVisible();
		await expect
			.poll(() => fragment.evaluate((node) => Boolean(node.closest('[data-material-usage-highlight="true"]'))))
			.toBe(true);
		await expect(fragment).toBeInViewport();
		await expect
			.poll(() => fragment.evaluate((node) => Boolean(node.closest('[data-material-usage-highlight="true"]'))))
			.toBe(false);
		const panel = sharedPage.getByRole("dialog", { name: "Fragments", exact: true });
		await panel.getByRole("button", { name: "Actions", exact: true }).click();
		await sharedPage.getByRole("menuitem", { name: "View usage" }).click();
		await usage.click();
		await expect
			.poll(() => fragment.evaluate((node) => Boolean(node.closest('[data-material-usage-highlight="true"]'))))
			.toBe(true);
	});
}

editorTest("shows the article-start fallback when a selected dependency disappears", async ({ editor, sharedPage }) => {
	const usage = await openUsageMenu(editor, sharedPage);
	await expect(usage).toBeVisible();
	await sharedPage.evaluate(async () => {
		const app = await window.app!;
		const commands = await window.debug.commands();
		const command = commands.article.features.setContent;
		const ctx = await app.contextFactory.fromWeb({ language: "en" });
		await command.do(
			command.params(
				ctx,
				{ path: "editor/consumer.md", catalogName: "editor", rawMarkdown: "true" },
				"# Consumer\n\nChanged article body\n",
			),
		);
	});
	await usage.click();
	await expect(sharedPage).toHaveURL(/\/consumer(?:\?|$)/);
	await expect(editor.body.getByText("Changed article body", { exact: true })).toBeVisible();
	await expect(
		sharedPage.getByText(
			"Showing the start of the article. The usage location is unavailable in the current content.",
			{ exact: true },
		),
	).toBeVisible();
});

editorTest("reports unexpected confirmation errors through the standard dialog", async ({ editor, sharedPage }) => {
	const usage = await openUsageMenu(editor, sharedPage);
	await expect(usage).toBeVisible();
	await sharedPage.evaluate(async () => {
		const command = (await window.debug.commands()).elements.fragment.getMaterialUsages;
		const execute = command.do.bind(command);
		command.do = async (args) => {
			if (args.request.coverage.type === "article") throw new Error("Confirmation regression probe");
			return execute(args);
		};
	});
	await usage.click();
	await expect(sharedPage.getByRole("dialog").filter({ hasText: "The action was not completed" })).toBeVisible();
});
