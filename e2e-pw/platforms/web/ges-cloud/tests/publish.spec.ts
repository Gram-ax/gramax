import { expect, type Page } from "@playwright/test";
import { GIT_CALL, GIT_UI, REMOTE_LIST } from "@utils/budgets";
import { ArticleEditorPom } from "@web/pom/editor.pom";
import { GitPom } from "@web/pom/git.pom";
import { publishTest } from "../fixtures/publish.fixture";
import { GesCloudPublishDialogPom } from "../pom/publishDialog.pom";
import { getWorkspaceGroup, readMarkdownFiles } from "../utils/gitlab";

// Hex: the editor's typography turns a typed `4x3` of a base-36 suffix into `4×3`, and the pushed text no longer matches.
const uniqueSuffix = () => Date.now().toString(16);

const listedCatalogTitle = (page: Page, repository: string) =>
	page.evaluate(async (repo) => {
		const response = await fetch("/enterprise-cloud/catalog/available");
		if (!response.ok) throw new Error(`catalog/available: ${response.status}`);
		const { catalogs }: { catalogs: { repo: string; title?: string }[] } = await response.json();
		return catalogs.find((catalog) => catalog.repo === repo)?.title;
	}, repository);

const appendParagraph = async (editor: ArticleEditorPom, text: string) => {
	// After publishing, the editor node can appear before Tiptap attaches the editor to it.
	await expect(() => editor.focusAtEnd(), "the article editor takes focus").toPass({ timeout: GIT_UI });
	await editor.press("Enter");
	await editor.type(text);
	await editor.forceSave();
};

/** Waits until a Markdown file of the GitLab project holds `text`: the push is done once the app says so. */
const expectPushed = async (projectPath: string, text: string) => {
	await expect(async () => {
		const files = await readMarkdownFiles(projectPath);
		expect(Object.values(files).join("\n---\n")).toContain(text);
	}).toPass({ timeout: GIT_CALL });
};

publishTest.describe("GES Cloud publishing a local catalog", () => {
	// Every case pushes to the external GitLab through GES, some of them twice.
	publishTest.describe.configure({ timeout: 240_000 });

	publishTest(
		"pushes the catalog to the workspace and lists it to its owner under its published title",
		async ({ member, createCatalog, publishCatalog }) => {
			const { catalogPage } = await createCatalog();
			const text = `E2E published paragraph ${uniqueSuffix()}`;
			await appendParagraph(new ArticleEditorPom(catalogPage), text);
			const publish = new GesCloudPublishDialogPom(member.page);

			const title = `E2E Catalog ${uniqueSuffix()}`;
			const group = await getWorkspaceGroup(member.page);
			const repositoryName = await publishCatalog(title);
			const repository = `${group}/${repositoryName}`;

			await member.page.waitForURL((url) => url.pathname.includes(`/${repositoryName}/`));
			await expect(publish.trigger).toBeHidden();
			await expect.poll(() => listedCatalogTitle(member.page, repository), { timeout: REMOTE_LIST }).toBe(title);
			await expectPushed(repository, text);
		},
	);

	publishTest(
		"publishes a change made after the catalog went out",
		async ({ member, createCatalog, publishCatalog }) => {
			const { catalogPage } = await createCatalog();
			const editor = new ArticleEditorPom(catalogPage);
			await appendParagraph(editor, `E2E first paragraph ${uniqueSuffix()}`);
			const repositoryName = await publishCatalog(`E2E Catalog ${uniqueSuffix()}`);
			await member.page.waitForURL((url) => url.pathname.includes(`/${repositoryName}/`));
			const change = `E2E later paragraph ${uniqueSuffix()}`;

			await appendParagraph(editor, change);
			await new GitPom(member.page).publish("E2E change after publishing");

			await expectPushed(`${await getWorkspaceGroup(member.page)}/${repositoryName}`, change);
		},
	);
});
