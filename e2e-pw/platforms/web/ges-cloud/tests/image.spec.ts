import { expect, type Page } from "@playwright/test";
import { GIT_CALL } from "@utils/budgets";
import type CatalogPage from "@web/pom/catalog.page";
import { ArticleEditorPom } from "@web/pom/editor.pom";
import { GitPom } from "@web/pom/git.pom";
import { filesUnder } from "@web/utils/workspaceFiles";
import { publishTest } from "../fixtures/publish.fixture";
import { getWorkspaceGroup, readMarkdownFiles, readRepository } from "../utils/gitlab";
import { articleImages, expectImageDisplayed, expectInLfs } from "../utils/image";

const IMAGE_FIXTURE = new URL("../../tests/editor/content-block/data/img.png", import.meta.url);
const IMAGE_MARKDOWN = /!\[\]\(\.\/\S+\.webp\)/;

const isImageFile = (path: string) => path.endsWith(".webp");

const attachImage = async (catalogPage: CatalogPage, editor: ArticleEditorPom) => {
	await catalogPage.raw.context().grantPermissions(["clipboard-read", "clipboard-write"]);
	await expect(editor.proseMirror).toBeVisible();
	await editor.focusAtEnd();
	await editor.press("Enter");
	await catalogPage.copyFileToClipboard(IMAGE_FIXTURE);
	await editor.press("ControlOrMeta+V");
	await expect(articleImages(catalogPage.raw)).toHaveCount(1);
	await editor.assertMarkdownContains(IMAGE_MARKDOWN);
};

const deleteImage = async (catalogPage: CatalogPage, editor: ArticleEditorPom) => {
	await articleImages(catalogPage.raw).click();
	await editor.press("Backspace");
	await expect(articleImages(catalogPage.raw)).toHaveCount(0);
	await editor.forceSave();
};

const catalogImageFiles = async (page: Page, catalogName: string) =>
	(await filesUnder(page, catalogName)).filter(isImageFile);

const publishNewCatalog = async (page: Page, publishCatalog: (title: string) => Promise<string>) => {
	const repositoryName = await publishCatalog(`E2E Catalog ${Date.now().toString(36)}`);
	await page.waitForURL((url) => url.pathname.includes(`/${repositoryName}/`));
	return `${await getWorkspaceGroup(page)}/${repositoryName}`;
};

const expectImagePushed = async (projectPath: string) => {
	await expect(async () => {
		const { paths } = await readRepository(projectPath);
		expect(paths.filter(isImageFile)).toHaveLength(1);
	}).toPass({ timeout: GIT_CALL });

	const { paths } = await readRepository(projectPath);
	const imagePath = paths.find(isImageFile);
	const imageName = imagePath.split("/").at(-1);

	expect(Object.values(await readMarkdownFiles(projectPath)).join("\n")).toContain(`](./${imageName})`);
	await expectInLfs(projectPath, imagePath);
};

const expectImageRemovedFromRepository = async (projectPath: string) => {
	await expect(async () => {
		const { paths } = await readRepository(projectPath);
		expect(paths.filter(isImageFile)).toEqual([]);
	}).toPass({ timeout: GIT_CALL });

	expect(Object.values(await readMarkdownFiles(projectPath)).join("\n")).not.toMatch(IMAGE_MARKDOWN);
};

publishTest.describe("GES Cloud image in a local catalog", () => {
	publishTest("attaches a pasted image to an article", async ({ member, createCatalog }) => {
		const { name, catalogPage } = await createCatalog();
		const editor = new ArticleEditorPom(catalogPage);

		await attachImage(catalogPage, editor);
		await member.page.reload();

		await expectImageDisplayed(member.page);
		await editor.assertMarkdownContains(IMAGE_MARKDOWN);
		expect(await catalogImageFiles(member.page, name)).toHaveLength(1);
	});

	publishTest("removes a deleted image from the catalog", async ({ member, createCatalog }) => {
		const { name, catalogPage } = await createCatalog();
		const editor = new ArticleEditorPom(catalogPage);
		await attachImage(catalogPage, editor);

		await deleteImage(catalogPage, editor);
		// The file is removed in the background, and a reload at this moment loses the removal.
		await expect.poll(() => catalogImageFiles(member.page, name)).toEqual([]);
		await member.page.reload();

		await expect(editor.proseMirror).toBeVisible();
		await expect(articleImages(member.page)).toHaveCount(0);
		expect(await editor.markdown()).not.toMatch(IMAGE_MARKDOWN);
		expect(await catalogImageFiles(member.page, name)).toEqual([]);
	});
});

publishTest.describe("GES Cloud image in a published catalog", () => {
	// Every case pushes to the external GitLab through GES, some of them twice.
	publishTest.describe.configure({ timeout: 240_000 });

	publishTest(
		"pushes an image attached after the catalog went out",
		async ({ member, createCatalog, publishCatalog }) => {
			const { catalogPage } = await createCatalog();
			const editor = new ArticleEditorPom(catalogPage);
			const projectPath = await publishNewCatalog(member.page, publishCatalog);

			await attachImage(catalogPage, editor);
			await new GitPom(member.page).publish("E2E image attached");

			await expectImagePushed(projectPath);
			await member.page.reload();
			await expectImageDisplayed(member.page);
		},
	);

	publishTest("pushes the removal of an image", async ({ member, createCatalog, publishCatalog }) => {
		const { catalogPage } = await createCatalog();
		const editor = new ArticleEditorPom(catalogPage);
		await attachImage(catalogPage, editor);
		const projectPath = await publishNewCatalog(member.page, publishCatalog);
		await expectImagePushed(projectPath);

		await deleteImage(catalogPage, editor);
		await new GitPom(member.page).publish("E2E image removed");

		await expectImageRemovedFromRepository(projectPath);
	});
});
