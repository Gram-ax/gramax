import type { Locator, Page as PlaywrightPage } from "@playwright/test";
import { expect } from "@playwright/test";
import { HOVER_REVEAL } from "@utils/budgets";

export type DropdownItemDto = {
	title: string | null;
	description: string | null;
	hasSubContent: boolean;
	locator: Locator;
};

/** Граница одной попытки внутри `toPass`: свойство цикла, а не операции. */
const ONE_ATTEMPT = 2_000;

export class DropdownItem {
	constructor(private _dto: DropdownItemDto) {}

	get raw(): DropdownItemDto {
		return this._dto;
	}

	get title(): string | null {
		return this._dto.title;
	}

	get description(): string | null {
		return this._dto.description;
	}

	get hasSubContent(): boolean {
		return this._dto.hasSubContent;
	}

	async click(): Promise<void> {
		await this._dto.locator.click();
	}

	async hover(): Promise<void> {
		await this._dto.locator.hover();
	}

	async assertVisible(): Promise<void> {
		await expect(this._dto.locator, "Dropdown item should be visible").toBeVisible({ visible: true });
	}

	async assertHidden(): Promise<void> {
		await expect(this._dto.locator, "Dropdown item should be hidden").toBeHidden();
	}
}

export class Dropdown {
	private _content: Locator;
	private _item: Locator;

	/**
	 * `revealedBy` — элемент, наведение на который проявляет триггер (ячейка таблицы для меню
	 * столбца и т. п.). Наведение на сам триггер такой контрол не вернёт: он скрыт, пока курсор
	 * не над проявляющим элементом.
	 */
	constructor(
		private _page: PlaywrightPage,
		private _trigger: Locator,
		content?: Locator,
		item?: Locator,
		private _revealedBy?: Locator,
	) {
		this._content = content ?? this._page.locator('[data-testid="dropdown-content"]:visible');
		this._item = item ?? this._page.getByTestId("dropdown-item");
	}

	async assertTriggerVisible(): Promise<void> {
		// Без явного таймаута: бюджет берётся из конфига. Прежние 500 мс были угаданной паузой —
		// после reload приложение рисует триггер дольше, и проходило это только потому, что
		// раньше перед вызовом стоял барьер.
		await expect(this._trigger, `${this._name()} trigger should be visible`).toBeVisible({
			visible: true,
		});
	}

	async assertContentVisible(): Promise<void> {
		await expect(this._content, `${this._name()} content should be visible`).toBeVisible({ visible: true });
	}

	async assertContentHidden(): Promise<void> {
		await expect(this._content, `${this._name()} content should be hidden`).toBeHidden();
	}

	async assertHasItems(items: Partial<Omit<DropdownItemDto, "locator">>[]): Promise<void> {
		// getItems() is a one-shot read with no auto-retry, so a list that is still settling (async
		// load, re-sort) gets compared half-built. Poll the whole comparison instead: toEqual over
		// objectContaining keeps the original semantics -- exact length, partial match per index.
		await expect
			.poll(async () => (await this.getItems()).map((item) => item.raw), { message: `${this._name()} items` })
			.toEqual(items.map((item) => expect.objectContaining(item)));
	}

	async assertHasItem(item: Partial<Omit<DropdownItemDto, "locator">>): Promise<void> {
		// Polled for the same reason as assertHasItems above: a menu still filling itself -- a plugin
		// appending its entry, an async load -- re-renders the content, and a one-shot read that lands
		// inside that re-render sees no items at all.
		await expect
			.poll(async () => (await this.getItems()).map((found) => found.raw), { message: `${this._name()} items` })
			.toEqual(expect.arrayContaining([expect.objectContaining(item)]));
	}

	async findItemByTitle(title: string): Promise<DropdownItem> {
		let item: DropdownItem | undefined;
		await expect(async () => {
			const items = await this.getItems();
			item = items.find((candidate) => candidate.title === title);
			expect(item, `Search ${this._name()} for ${title}`).toBeDefined();
		}).toPass();
		return item as DropdownItem;
	}

	async isOpen(): Promise<boolean> {
		return await this._content.isVisible();
	}

	/**
	 * Условие выхода — открытое меню, а не состоявшийся клик.
	 *
	 * Часть триггеров проявляется по наведению, и reveal снимает любая перерисовка: между
	 * проверкой видимости и кликом элемент успевает уйти в скрытые, а `click()` потом честно ждёт
	 * его до самого таймаута — вернуть элемент могло бы одно повторное наведение. Поэтому попытка
	 * наводится заново, но **только если триггер пропал**: у обычных кнопок лишний hover ни к
	 * чему, а у меню, открывающихся по наведению, он бы всё испортил. Наводимся на `revealedBy`,
	 * если он задан: меню столбца проявляет ячейка, а не сама кнопка, и наведение на скрытую
	 * кнопку не вернуло бы ничего. Уже открытое меню попытка не трогает: клик по триггеру
	 * переключающий, и слепой ретрай закрыл бы открытое.
	 */
	async open(): Promise<void> {
		await this.assertContentHidden();

		await expect(async () => {
			if (await this.isOpen()) return;
			if (!(await this._trigger.isVisible())) await this._reveal();
			// Видимость проверяется внутри попытки, а не до цикла: снаружи её нечем вернуть, и
			// потерянный reveal падал здесь, так и не дойдя до наведения.
			await expect(this._trigger, `${this._name()} trigger should be visible`).toBeVisible({
				timeout: ONE_ATTEMPT,
			});
			await this._trigger.click({ timeout: ONE_ATTEMPT });
			await expect(this._content, `${this._name()} content should be visible`).toBeVisible({
				timeout: ONE_ATTEMPT,
			});
		}).toPass({ timeout: HOVER_REVEAL });
	}

	/**
	 * Проявляющий элемент получает курсор снаружи. Контролы таблицы проявляются на входе курсора в
	 * таблицу (`useHover`), а наведение туда, где курсор уже стоит, входа не дает: после закрытого
	 * меню кнопка так и оставалась скрытой.
	 */
	private async _reveal(): Promise<void> {
		if (!this._revealedBy) return this._trigger.hover({ timeout: ONE_ATTEMPT });
		await this._page.mouse.move(0, 0);
		await this._revealedBy.hover({ timeout: ONE_ATTEMPT });
	}

	// A menu starts listening for Escape in an effect after it is shown (`AddCatalogMenu`), so an early press
	// is lost. Only a menu still `data-state="open"` a whole attempt after the press did not hear it: pressed
	// sooner, a second Escape can reach the layer under a menu that is closing, a modal among them.
	async close(): Promise<void> {
		await this.assertContentVisible();
		const unheard = this._content.and(this._page.locator('[data-state="open"]'));
		await this._page.keyboard.press("Escape");
		let pressAgain = false;
		await expect(async () => {
			if (pressAgain) await this._page.keyboard.press("Escape");
			pressAgain = true;
			await expect(unheard).toHaveCount(0, { timeout: ONE_ATTEMPT });
		}).toPass({ timeout: HOVER_REVEAL });
		await this.assertContentHidden();
	}

	async getItems(): Promise<DropdownItem[]> {
		const list = this._content.locator(this._item);
		// Снимок за один заход в страницу. Пер-элементное чтение гонялось с пересборкой списка:
		// между .all() и getAttribute у nth(i) уже не было узла, и тест падал на таймауте чтения.
		const snapshot = await list.evaluateAll((nodes) =>
			nodes.map((node) => ({
				text: (node as HTMLElement).innerText ?? "",
				testid: node.getAttribute("data-testid"),
			})),
		);

		return snapshot.map((raw, index) => {
			const [title, ...description] = raw.text.trim().split("\n");
			return new DropdownItem({
				title: title || null,
				description: description.join("\n") || null,
				hasSubContent: raw.testid === "sub-content",
				locator: list.nth(index),
			});
		});
	}

	protected _name(): string {
		return this.constructor.name;
	}
}
