import { expect, type Page } from "@playwright/test";
import { md } from "@utils/utils";
import { editorTest } from "@web/fixtures/editor.fixture";
import { exportArticleToDocx } from "@web/utils/docxExport";

const TITLE = "Запуск портала документации";

const LAUNCH_PLAN = md`
	\`\`\`mermaid
	gantt
	    title ${TITLE}
	    dateFormat YYYY-MM-DD
	    excludes weekends

	    section Подготовка
	    Анализ и ТЗ            :done,      tz,    2026-10-01, 5d
	    Настройка инстансов    :done,      inst,  after tz, 3d
	    section Контент
	    Перенос статей         :active,    move,  after inst, 8d
	    Редактура              :           edit,  after move, 5d
	    section Запуск
	    Обучение авторов       :crit,      learn, 2026-10-19, 4d
	    Запуск портала         :milestone, go,    after edit learn, 0d
	\`\`\`
`;

const gantt = (page: Page) => page.getByRole("img", { name: TITLE });

editorTest.describe("Gantt diagram", () => {
	editorTest("draws a mermaid gantt as the Gramax Gantt", async ({ editor, sharedPage }) => {
		await editor.setMarkdown(LAUNCH_PLAN);

		await expect(gantt(sharedPage)).toBeVisible();
		for (const name of ["Анализ и ТЗ", "Перенос статей", "Запуск портала"])
			await expect(gantt(sharedPage).getByText(name, { exact: true })).toBeVisible();
		for (const status of ["Done", "In progress", "Critical", "Planned", "Milestone"])
			await expect(gantt(sharedPage).getByText(status, { exact: true })).toBeVisible();
	});

	editorTest("opens the Gantt full screen on double click", async ({ editor, sharedPage }) => {
		await editor.setMarkdown(LAUNCH_PLAN);
		await gantt(sharedPage).dblclick();

		await expect(gantt(sharedPage)).toHaveCount(2);
		await expect(gantt(sharedPage).last().getByText("Анализ и ТЗ", { exact: true })).toBeVisible();
	});

	editorTest("previews the Gantt in the code window", async ({ editor, sharedPage }) => {
		await editor.setMarkdown(LAUNCH_PLAN);
		await gantt(sharedPage).click();
		await sharedPage.getByRole("button", { name: "Edit" }).click();

		const preview = sharedPage.getByRole("dialog").getByRole("img", { name: TITLE });
		await expect(preview).toBeVisible();
		await expect(preview.getByText("Редактура", { exact: true })).toBeVisible();

		await sharedPage.getByRole("dialog").getByText(`title ${TITLE}`).click();
		await sharedPage.keyboard.press("End");
		await sharedPage.keyboard.type(" 2");
		await expect(sharedPage.getByRole("dialog").getByRole("img", { name: `${TITLE} 2` })).toBeVisible();
	});

	editorTest("keeps the page colours in the picture of a Word export", async ({ editor, sharedPage }) => {
		await editor.setMarkdown(LAUNCH_PLAN);
		await expect(gantt(sharedPage)).toBeVisible();

		await sharedPage.getByTestId("article-actions").click();
		await sharedPage.getByRole("menuitem", { name: /Export/i }).click();
		const docx = await exportArticleToDocx(sharedPage);
		const [picture] = Object.keys(docx.files).filter((path) => /^word\/media\/.*\.png$/.test(path));
		const png = await docx.file(picture).async("base64");

		// The picture is the one Word gets, rasterised where the page's theme variables do not reach.
		const colours = await gantt(sharedPage).evaluate(async (svg: SVGSVGElement, png: string) => {
			const image = new Image();
			image.src = `data:image/png;base64,${png}`;
			await image.decode();
			const canvas = document.createElement("canvas");
			canvas.width = image.naturalWidth;
			canvas.height = image.naturalHeight;
			const context = canvas.getContext("2d");
			context.drawImage(image, 0, 0);
			const scale = image.naturalWidth / svg.viewBox.baseVal.width;

			return ["done", "active", "crit", "planned"].map((status) => {
				const bar = svg.querySelector<SVGRectElement>(`.gx-gantt-bar-${status} .gx-card`);
				const box = bar.getBBox();
				// near the right end of the bar: its middle carries the dates
				const [red, green, blue] = context.getImageData(
					Math.round((box.x + box.width - 3) * scale),
					Math.round((box.y + box.height / 2) * scale),
					1,
					1,
				).data;
				return { status, onPage: getComputedStyle(bar).fill, inWord: `rgb(${red}, ${green}, ${blue})` };
			});
		}, png);

		for (const { status, onPage, inWord } of colours) expect(inWord, `${status} bar in Word`).toBe(onPage);
	});
});
