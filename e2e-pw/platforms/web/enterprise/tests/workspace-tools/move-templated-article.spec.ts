import { expect, type Locator, type Page } from "@playwright/test";
import { evaluateOnApp } from "@utils/app";
import { HOVER_REVEAL } from "@utils/budgets";
import { articleActionsButton, navItem } from "@utils/catalogTree";
import { gotoWhenReady } from "@utils/navigation";
import type { FileTree } from "@web/utils";
import { CATALOG_TEMPLATE, toolsTest as test } from "../../fixtures/workspaceTools.fixture";
import { readWorkspaceFile, writeLocalCatalog } from "../../utils/toolsApp";
import { TOOLS } from "../../utils/toolsData";

/** One attempt inside a `toPass` loop: a property of the loop, not of the operation. */
const ONE_ATTEMPT = 2_000;

const SOURCE = { name: "e2e-move-source", title: "E2E move source" };
const TARGET = { name: "e2e-move-target", title: "E2E move target" };
/** A catalog with a template of its own under the id of the shared one. */
const TAKEN = { name: "e2e-move-taken", title: "E2E taken target", template: "Taken instruction" };

const BY_SHARED = { name: "by-shared", title: "Made from shared", field: "Field value kept on the move" };
const BY_CATALOG = { name: "by-catalog", title: "Made from catalog template" };
const SECTION = { name: "section", title: "Section with templated" };
const INNER = { name: "inner", title: "Inner from catalog template" };

const SHARED_HINT = "Articles from templates in the shared materials can move within the workspace";

const page = (title: string, order: number, extra = "", body = "") =>
	`---\ntitle: ${title}\norder: ${order}\n${extra}---\n\n${body}`;

const catalogs: Record<string, FileTree> = {
	[SOURCE.name]: {
		".doc-root.yaml": `title: ${SOURCE.title}\nsyntax: xml\n`,
		[`${BY_SHARED.name}.md`]: page(
			BY_SHARED.title,
			1,
			`template: ${TOOLS.instruction.id}\nfields:\n  - name: note\n    value: ${BY_SHARED.field}\n`,
		),
		[`${BY_CATALOG.name}.md`]: page(BY_CATALOG.title, 2, `template: ${CATALOG_TEMPLATE.id}\n`),
		[SECTION.name]: {
			"_index.md": page(SECTION.title, 3, "", "Section text\n"),
			[`${INNER.name}.md`]: page(INNER.title, 1, `template: ${CATALOG_TEMPLATE.id}\n`),
		},
		".gramax": {
			templates: {
				[`${CATALOG_TEMPLATE.id}.md`]: page(CATALOG_TEMPLATE.title, 1, "", `${CATALOG_TEMPLATE.text}\n`),
			},
		},
	},
	[TARGET.name]: {
		".doc-root.yaml": `title: ${TARGET.title}\nsyntax: xml\n`,
		"existing.md": page("Existing", 1, "", "Existing article\n"),
	},
	[TAKEN.name]: {
		".doc-root.yaml": `title: ${TAKEN.title}\nsyntax: xml\n`,
		"existing.md": page("Existing", 1, "", "Existing article\n"),
		".gramax": { templates: { [`${TOOLS.instruction.id}.md`]: page(TAKEN.template, 1, "", "Taken text\n") } },
	},
};

/**
 * Writes the source and the two target catalogs afresh and opens an article of the source. The navigation is a real
 * page load, which is what makes the app scan the catalogs again.
 */
const openSource = async (sharedPage: Page, baseURL: string, article: string) => {
	for (const [name, tree] of Object.entries(catalogs)) await writeLocalCatalog(sharedPage, name, tree);
	await gotoWhenReady(sharedPage, `${baseURL}/${SOURCE.name}/${article}`);
	await expect(navItem(sharedPage, BY_SHARED.title)).toBeVisible();
};

const removeCatalogs = async (sharedPage: Page) =>
	evaluateOnApp(
		sharedPage,
		async (names) => {
			const fp = (await window.app!).wm.current().getFileProvider();
			for (const name of names) {
				const root = window.debug.intoPath(name);
				if (await fp.exists(root)) await fp.delete(root);
			}
		},
		Object.keys(catalogs),
	);

/** Opens the row's "Article actions" menu and hands back its Move item; the row reveals its button on hover. */
const moveItem = async (sharedPage: Page, title: string): Promise<Locator> => {
	const move = sharedPage.getByRole("menuitem", { name: "Move", exact: true });
	await expect(async () => {
		if (!(await move.isVisible())) {
			await navItem(sharedPage, title).hover({ timeout: ONE_ATTEMPT });
			await articleActionsButton(sharedPage, title).click({ timeout: ONE_ATTEMPT });
		}
		await expect(move).toBeVisible({ timeout: ONE_ATTEMPT });
	}).toPass({ timeout: HOVER_REVEAL });
	return move;
};

/** Opens Move's list of the workspace catalogs, which fills itself in after it opens, and picks one. */
const moveTo = async (sharedPage: Page, move: Locator, catalogTitle: string) => {
	const target = sharedPage.getByRole("menuitem", { name: catalogTitle, exact: true });
	await expect(async () => {
		if (!(await target.isVisible())) await move.click({ timeout: ONE_ATTEMPT });
		await expect(target).toBeVisible({ timeout: ONE_ATTEMPT });
	}).toPass({ timeout: HOVER_REVEAL });
	await target.click();
};

test.describe("Moving an article made from a template to another catalog", () => {
	test.afterEach(async ({ sharedPage }) => {
		await removeCatalogs(sharedPage);
	});

	test("moves an article made from a shared template, which opens there with the template and its props", async ({
		sharedPage,
		baseURL,
	}) => {
		await openSource(sharedPage, baseURL!, BY_SHARED.name);
		await expect(sharedPage.getByText(TOOLS.instruction.text, { exact: true })).toBeVisible();

		const move = await moveItem(sharedPage, BY_SHARED.title);
		await expect(move).toBeEnabled();
		await moveTo(sharedPage, move, TARGET.title);

		await expect(sharedPage).toHaveURL(new RegExp(`/${TARGET.name}/${BY_SHARED.name}(/|$)`));
		await expect(navItem(sharedPage, "Existing")).toBeVisible();
		await expect(navItem(sharedPage, BY_SHARED.title)).toBeVisible();
		await expect(sharedPage.getByText(TOOLS.instruction.text, { exact: true })).toBeVisible();

		const moved = await readWorkspaceFile(sharedPage, `${TARGET.name}/${BY_SHARED.name}/_index.md`);
		expect(moved, "the moved article keeps its template").toContain(`template: ${TOOLS.instruction.id}`);
		expect(moved, "the moved article keeps its field").toContain(BY_SHARED.field);
		expect(await readWorkspaceFile(sharedPage, `${SOURCE.name}/${BY_SHARED.name}.md`)).toBeNull();
	});

	test("refuses a shared template the target catalog has its own template for, and leaves the article in place", async ({
		sharedPage,
		baseURL,
	}) => {
		await openSource(sharedPage, baseURL!, BY_SHARED.name);

		await moveTo(sharedPage, await moveItem(sharedPage, BY_SHARED.title), TAKEN.title);

		const refusal =
			`The article cannot be moved to ${TAKEN.title}: its ${TAKEN.template} template would replace ` +
			`${TOOLS.instruction.title} from the shared materials. Choose another catalog.`;
		const error = sharedPage.getByRole("dialog").filter({ hasText: refusal });
		await expect(error.getByText(refusal, { exact: true })).toBeVisible();
		await error.getByRole("button", { name: "Close", exact: true }).click();
		await expect(error).toBeHidden();

		await expect(sharedPage).toHaveURL(new RegExp(`/${SOURCE.name}/${BY_SHARED.name}(/|$)`));
		await expect(navItem(sharedPage, BY_SHARED.title)).toBeVisible();
		expect(await readWorkspaceFile(sharedPage, `${SOURCE.name}/${BY_SHARED.name}.md`)).not.toBeNull();
		expect(await readWorkspaceFile(sharedPage, `${TAKEN.name}/${BY_SHARED.name}/_index.md`)).toBeNull();
	});
});

test.describe("Move of an item that uses a template of its own catalog", () => {
	test.afterEach(async ({ sharedPage }) => {
		await removeCatalogs(sharedPage);
	});

	test("is unavailable for the article, naming the catalog template and the shared templates", async ({
		sharedPage,
		baseURL,
	}) => {
		await openSource(sharedPage, baseURL!, BY_CATALOG.name);

		const move = await moveItem(sharedPage, BY_CATALOG.title);
		await expect(move).toBeDisabled();
		await move.hover();
		await expect(sharedPage.getByRole("tooltip")).toHaveText(
			`This article uses a catalog template, and the template cannot move with it. ${SHARED_HINT}`,
		);
	});

	test("is unavailable for the section that holds such an article, naming the article", async ({
		sharedPage,
		baseURL,
	}) => {
		await openSource(sharedPage, baseURL!, BY_CATALOG.name);

		const move = await moveItem(sharedPage, SECTION.title);
		await expect(move).toBeDisabled();
		await move.hover();
		await expect(sharedPage.getByRole("tooltip")).toHaveText(
			`The section contains “${INNER.title}”, which uses a catalog template, and the template cannot move ` +
				`with the section. ${SHARED_HINT}`,
		);
	});
});
