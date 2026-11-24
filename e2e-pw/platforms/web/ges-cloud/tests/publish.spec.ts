import { expect } from "@playwright/test";
import { GIT_CALL } from "@utils/budgets";
import { ArticleEditorPom } from "@web/pom/editor.pom";
import { GitPom } from "@web/pom/git.pom";
import { publishTest } from "../fixtures/publish.fixture";
import { GesCloudPublishDialogPom } from "../pom/publishDialog.pom";
import { getWorkspaceGroup, readMarkdownFiles } from "../utils/gitlab";

const uniqueSuffix = () => Date.now().toString(36);

const appendParagraph = async (editor: ArticleEditorPom, text: string) => {
	await expect(editor.proseMirror).toBeVisible();
	await editor.focusAtEnd();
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
		"pushes the catalog to a repository of the workspace",
		async ({ member, createCatalog, publishCatalog }) => {
			const { catalogPage } = await createCatalog();
			const text = `E2E published paragraph ${uniqueSuffix()}`;
			await appendParagraph(new ArticleEditorPom(catalogPage), text);
			const publish = new GesCloudPublishDialogPom(member.page);

			const repositoryName = await publishCatalog(`E2E Catalog ${uniqueSuffix()}`);

			await member.page.waitForURL((url) => url.pathname.includes(`/${repositoryName}/`));
			await expect(publish.trigger).toBeHidden();
			await expectPushed(`${await getWorkspaceGroup(member.page)}/${repositoryName}`, text);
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
