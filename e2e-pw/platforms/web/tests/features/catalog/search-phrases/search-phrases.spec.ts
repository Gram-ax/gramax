import { expect } from "@playwright/test";
import { catalogTest as test } from "@web/fixtures/catalog.fixture";

const cases = [
	{ title: "Several phrases", slug: "several", phrases: ["First phrase", "Second phrase", "Third phrase"] },
	{ title: "Single phrase", slug: "single", phrases: ["Only phrase"] },
];

test.use({
	files: {
		phrases: {
			"doc-root.yml": "title: Search phrases\n",
			...Object.fromEntries(
				cases.map(({ title, slug, phrases }) => [
					`${slug}.md`,
					`---\ntitle: ${title}\nsearchPhrases: ${JSON.stringify(phrases)}\n---\n\nArticle body\n`,
				]),
			),
		},
	},
	startUrl: "/-/-/-/-/phrases/several",
});

for (const { title, slug, phrases } of cases) {
	test(`${title}: removed phrases disappear immediately and stay removed after saving`, async ({ catalogPage }) => {
		await catalogPage.goto(`/-/-/-/-/phrases/${slug}`);
		await catalogPage.openArticleProps(title);
		const dialog = catalogPage.modal;
		for (const phrase of phrases) {
			await expect(dialog.getByText(phrase, { exact: true })).toBeVisible();
			await dialog
				.getByLabel(/^(Delete|Удалить)$/)
				.first()
				.click();
			await expect(dialog.getByText(phrase, { exact: true })).toBeHidden();
		}
		await expect(dialog.getByLabel(/^(Delete|Удалить)$/)).toHaveCount(0);
		await catalogPage.saveSettings();
		await catalogPage.openArticleProps(title);
		for (const phrase of phrases) await expect(dialog.getByText(phrase, { exact: true })).toBeHidden();
		await expect(dialog.getByLabel(/^(Delete|Удалить)$/)).toHaveCount(0);
		const content = await catalogPage.readFile(`phrases/${slug}.md`);
		for (const phrase of phrases) expect(content).not.toContain(phrase);
		if (test.info().repeatEachIndex === 0)
			await dialog.screenshot({ path: test.info().outputPath(`cleared-${slug}.png`) });
	});
}
