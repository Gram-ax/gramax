import { expect, type Locator, type Page } from "@playwright/test";

export class ArticlePropertiesPopoverPom {
	constructor(
		private readonly _page: Page,
		private readonly _trigger: Locator,
	) {}

	get content(): Locator {
		return this._page.locator('[data-testid="article-properties-popover"]:visible');
	}

	get articleTags(): Locator {
		return this._trigger
			.locator("xpath=ancestor::*[@data-testid='article-properties-section']")
			.getByTestId("property-tag");
	}

	async open(): Promise<void> {
		await expect(this.content).toBeHidden();
		await this._trigger.click();
		await expect(this.content).toBeVisible();
	}

	async close(): Promise<void> {
		await this._trigger.click();
		await expect(this.content).toBeHidden();
	}

	addProperty(): Locator {
		return this.content.getByRole("button", { name: "Add property", exact: true });
	}

	row(name: string): Locator {
		return this.content.getByTestId("article-property-row").filter({
			has: this._page.getByTestId("article-property-name").getByText(name, { exact: true }),
		});
	}

	propertyName(name: string): Locator {
		return this.row(name).getByTestId("article-property-name");
	}

	propertyValue(name: string): Locator {
		return this.row(name).getByTestId("article-property-value");
	}

	async openEditor(name: string): Promise<void> {
		const nameItem = this.propertyName(name);

		await nameItem.hover();
		await nameItem.getByRole("button", { name: "Edit property" }).click();
	}

	async selectEnumValue(propertyName: string, value: string): Promise<void> {
		await this.propertyValue(propertyName).click();
		await this._page.getByRole("menuitemradio", { name: value, exact: true }).click();
	}

	async move(sourceName: string, targetName: string): Promise<void> {
		const sourceNameItem = this.propertyName(sourceName);
		const targetRow = this.row(targetName);

		await sourceNameItem.hover();
		const handle = sourceNameItem.getByRole("button", { name: "Move property" });
		const [handleBox, targetBox] = await Promise.all([handle.boundingBox(), targetRow.boundingBox()]);
		if (!handleBox || !targetBox) throw new Error("Property reorder controls are not visible");

		await this._page.mouse.move(handleBox.x + handleBox.width / 2, handleBox.y + handleBox.height / 2);
		await this._page.mouse.down();
		await this._page.mouse.move(handleBox.x + handleBox.width / 2, handleBox.y + handleBox.height / 2 + 6, {
			steps: 2,
		});
		await this._page.mouse.move(targetBox.x + targetBox.width / 2, targetBox.y + targetBox.height / 2, {
			steps: 8,
		});
		await this._page.mouse.up();
	}
}
