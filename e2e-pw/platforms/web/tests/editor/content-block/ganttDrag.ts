import type { Locator, Page } from "@playwright/test";

export const TITLE = "Запуск портала документации";

export const PLAN = [
	"gantt",
	`    title ${TITLE}`,
	"    dateFormat YYYY-MM-DD",
	"",
	"    section Подготовка",
	"    Анализ и ТЗ            :done,      tz,    2026-10-01, 5d",
	"    Настройка инстансов    :done,      inst,  after tz, 3d",
	"    section Контент",
	"    Перенос статей         :active,    move,  after inst, 8d",
	"    Запуск                 :milestone, go,    2026-10-20, 0d",
].join("\n");

export const gantt = (page: Page) => page.getByRole("img", { name: TITLE });

// A day on the scale, from the centres of two neighbouring day numbers in the header.
export const dayGeometry = async (chart: Locator) => {
	const box = async (day: string) => (await chart.getByText(day, { exact: true }).first().boundingBox())!;
	const [first, second] = [await box("2"), await box("3")];
	const width = second.x + second.width / 2 - (first.x + first.width / 2);
	const startOf = async (day: string) => {
		const label = await box(day);
		return label.x + label.width / 2 - width / 2;
	};
	return { width, startOf };
};

export const drag = async (page: Page, from: { x: number; y: number }, dx: number) => {
	await page.mouse.move(from.x, from.y);
	await page.mouse.down();
	for (let step = 1; step <= 5; step++) await page.mouse.move(from.x + (dx * step) / 5, from.y);
	await page.mouse.up();
};

export const centerOf = async (locator: Locator) => {
	const box = (await locator.boundingBox())!;
	return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
};
