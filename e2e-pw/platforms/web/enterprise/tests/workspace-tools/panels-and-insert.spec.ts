import { expect } from "@playwright/test";
import {
	ARTICLES,
	CATALOG_FRAGMENT,
	CATALOG_LOOP,
	toolsTest as test,
	workspaceFragment,
} from "../../fixtures/workspaceTools.fixture";
import { ToolsPickerPom } from "../../pom/workspaceTools.pom";
import { readWorkspaceFile, toolLink } from "../../utils/toolsApp";
import { TOOLS } from "../../utils/toolsData";

test.describe("Fragments panel in an ordinary catalog", () => {
	test("shows the workspace tools as a read-only tree whose tools open in the tools catalog", async ({
		sharedPage,
		editor,
		openArticle,
		openFragmentsPicker,
		fragmentsPanel,
	}) => {
		await openArticle();
		const picker = await openFragmentsPicker();
		await picker.manage.click();
		await expect(fragmentsPanel.panel).toBeVisible();

		await fragmentsPanel.switchTo("workspace");
		await expect(fragmentsPanel.tree).toBeVisible();
		await expect(fragmentsPanel.createButton).toHaveCount(0);
		// Folders start closed, as in the navigation; the chevron opens one, its title would open its own tool.
		await fragmentsPanel.setFolder(TOOLS.legal.id, true);
		// The panel manages tools rather than inserts them: an empty tool and a folder are rows like any other.
		for (const tool of [TOOLS.requisites, TOOLS.shared, TOOLS.empty, TOOLS.legal])
			await expect(fragmentsPanel.node(tool.id)).toBeEnabled();
		// A row is named by its title and described by the tool's text, as in the catalog tab.
		await expect(fragmentsPanel.node(TOOLS.untitled.id)).toHaveAccessibleName("Untitled");
		await expect(fragmentsPanel.node(TOOLS.untitled.id)).toHaveAccessibleDescription(TOOLS.untitled.text);

		const target = await toolLink(sharedPage, "fragment", TOOLS.requisites.id);
		await fragmentsPanel.open(TOOLS.requisites.id);
		await expect(sharedPage).toHaveURL((current) => current.pathname === target);
		// The panel stays open over the tool and repeats its text as the row's description.
		await expect(editor.body.getByText(TOOLS.requisites.text, { exact: true })).toBeVisible();
	});

	test("clears the search when the scope switches, and searches only the chosen scope", async ({
		openArticle,
		openFragmentsPicker,
		fragmentsPanel,
	}) => {
		await openArticle();
		const picker = await openFragmentsPicker();
		await picker.manage.click();
		await expect(fragmentsPanel.panel).toBeVisible();

		await fragmentsPanel.search.fill("Support");
		await expect(fragmentsPanel.panel.getByText(CATALOG_FRAGMENT.title, { exact: true })).toBeVisible();

		await fragmentsPanel.switchTo("workspace");
		await expect(fragmentsPanel.search).toHaveValue("");
		await fragmentsPanel.search.fill(TOOLS.disclaimer.title);
		await expect(fragmentsPanel.node(TOOLS.disclaimer.id)).toBeVisible();
		await expect(fragmentsPanel.node(TOOLS.shared.id)).toHaveCount(0);
		await expect(fragmentsPanel.panel.getByText(CATALOG_FRAGMENT.title, { exact: true })).toHaveCount(0);

		await fragmentsPanel.switchTo("catalog");
		await expect(fragmentsPanel.search).toHaveValue("");
	});

	test("offers the same search and the same nothing-found state in both scopes", async ({
		openArticle,
		openFragmentsPicker,
		fragmentsPanel,
	}) => {
		await openArticle();
		const picker = await openFragmentsPicker();
		await picker.manage.click();
		await expect(fragmentsPanel.panel).toBeVisible();

		for (const scope of ["catalog", "workspace"] as const) {
			await fragmentsPanel.switchTo(scope);
			await expect(fragmentsPanel.search).toHaveAttribute("placeholder", "Search fragments...");
			await fragmentsPanel.search.fill("zzzz");
			await expect(fragmentsPanel.panel.getByText("No fragments found", { exact: true })).toBeVisible();
		}
	});
});

test.describe("Inserting a fragment", () => {
	test("searches both groups and writes a workspace fragment with its scope", async ({
		sharedPage,
		editor,
		openArticle,
		openFragmentsPicker,
	}) => {
		await openArticle();
		await editor.focusAtEnd();
		const picker = await openFragmentsPicker();
		await expect(picker.groupCatalog).toBeVisible();
		await expect(picker.groupWorkspace).toBeVisible();

		await picker.search.fill("contacts");
		await expect(picker.catalogItem(CATALOG_FRAGMENT.title)).toBeVisible();
		await expect(picker.node(TOOLS.shared.id)).toBeVisible();
		await expect(picker.node(TOOLS.disclaimer.id)).toHaveCount(0);

		await picker.choose(TOOLS.shared.id);
		await expect(sharedPage.getByText(TOOLS.shared.text)).toBeVisible();
		await editor.forceSave();

		const markup = workspaceFragment(TOOLS.shared.id);
		await editor.assertMarkdownContains(markup);
		await expect.poll(() => readWorkspaceFile(sharedPage, `${ARTICLES}/host.md`)).toContain(markup);
	});

	test("greys out the empty tool", async ({ editor, openArticle, openFragmentsPicker }) => {
		await openArticle();
		await editor.focusAtEnd();
		const picker = await openFragmentsPicker();
		await picker.assertInactive(TOOLS.empty.id);
		await picker.assertSelectable(TOOLS.shared.id);
	});

	test("opens and closes the tool with children, a folder closed at first, and stays open meanwhile", async ({
		editor,
		openArticle,
		openFragmentsPicker,
	}) => {
		await openArticle();
		await editor.focusAtEnd();
		const picker = await openFragmentsPicker();
		await picker.assertFolder(TOOLS.legal.id, false);
		await expect(picker.node(TOOLS.disclaimer.id)).toHaveCount(0);

		await picker.setFolder(TOOLS.legal.id, true);
		await picker.assertFolder(TOOLS.legal.id, true);
		await expect(picker.node(TOOLS.disclaimer.id)).toBeVisible();

		await picker.setFolder(TOOLS.legal.id, false);
		await picker.assertFolder(TOOLS.legal.id, false);
		await expect(picker.node(TOOLS.disclaimer.id)).toHaveCount(0);
	});
});

test.describe("The manage item", () => {
	test("of fragments is one, and opens the panel that switches between the catalog and the workspace", async ({
		openArticle,
		editor,
		openFragmentsPicker,
		fragmentsPanel,
	}) => {
		await openArticle();
		await editor.focusAtEnd();
		const picker = await openFragmentsPicker();
		await expect(picker.menu.getByRole("menuitem", { name: /^Manage/ })).toHaveCount(1);
		await picker.manage.click();
		await expect(fragmentsPanel.panel).toBeVisible();

		await fragmentsPanel.switchTo("workspace");
		await expect(fragmentsPanel.node(TOOLS.legal.id)).toBeVisible();
	});

	test("of templates is one, and opens the panel that switches between the catalog and the workspace", async ({
		sharedPage,
		openArticle,
		templatesPanel,
	}) => {
		await openArticle("blank");
		const picker = await ToolsPickerPom.openTemplates(sharedPage, "Blank");
		await expect(picker.menu.getByRole("menuitem", { name: /^Manage/ })).toHaveCount(1);
		await picker.manage.click();
		await expect(templatesPanel.panel).toBeVisible();

		await templatesPanel.switchTo("workspace");
		await expect(templatesPanel.tree).toBeVisible();
	});
});

test.describe("A fragment that cannot be shown", () => {
	test("names what is missing, and an untyped fragment falls back to the workspace tools", async ({
		sharedPage,
		openArticle,
	}) => {
		await openArticle("host", {
			host: [
				'<fragment id="qqqq"/>',
				'<fragment id="wwww" type="workspace" branch="master"/>',
				`<fragment id="${CATALOG_LOOP.id}"/>`,
				`<fragment id="${TOOLS.shared.id}"/>`,
			].join("\n\n"),
		});

		await expect(
			sharedPage.getByText(
				"Fragment qqqq was found neither in the catalog nor in the shared materials. " +
					"Path in the catalog: .gramax/fragments/qqqq.md",
				{ exact: true },
			),
		).toBeVisible();
		await expect(
			sharedPage.getByText("Fragment wwww was found neither in the catalog nor in the shared materials", {
				exact: true,
			}),
		).toBeVisible();
		await expect(sharedPage.getByText(`.gramax/fragments/${CATALOG_LOOP.id}.md`)).toBeVisible();
		await expect(sharedPage.getByText(TOOLS.shared.text)).toBeVisible();
	});
});
