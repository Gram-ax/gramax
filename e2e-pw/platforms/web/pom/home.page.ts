import type { Locator, Page as PlaywrightPage } from "@playwright/test";
import { expect } from "@playwright/test";
import type Button from "@shared-pom/button";
import { Dropdown } from "@shared-pom/dropdown";
import BaseSharedPage from "@shared-pom/page";
import Theme from "@shared-pom/theme";
import { WorkspacePom } from "./workspace.pom";

export default class TopMenu {
	private _locator: Locator;

	constructor(private _page: PlaywrightPage) {
		this._locator = this._page.getByTestId("top-menu");
	}

	async assertVisible(): Promise<void> {
		await expect(this._locator, "TopBar should be visible").toBeVisible({ visible: true });
	}

	async getAddCatalog(): Promise<Dropdown> {
		const dropdown = new Dropdown(this._page, this._locator.getByTestId("add-catalog"), undefined, undefined);

		await dropdown.assertTriggerVisible();
		return dropdown;
	}

	async getSwitchWorkspace(): Promise<[WorkspacePom, Dropdown]> {
		const workspace = new WorkspacePom(this._page);
		const dropdown = new Dropdown(
			this._page,
			this._locator.getByTestId(WorkspacePom.SwitchWorkspaceTriggerTestId),
			undefined,
			undefined,
		);

		await dropdown.assertTriggerVisible();
		return [workspace, dropdown];
	}

	async getSwitchUiLanguage(): Promise<Dropdown> {
		const dropdown = new Dropdown(
			this._page,
			this._locator.getByTestId("switch-ui-language"),
			undefined,
			undefined,
		);

		await dropdown.assertTriggerVisible();
		return dropdown;
	}

	async getSwitchTheme(): Promise<[Theme, Button]> {
		const theme = new Theme(this._page);
		const button = await theme.switch(this._locator);

		await button.assertVisible();
		return [theme, button];
	}
}

export class HomePage extends BaseSharedPage {
	get topBar() {
		return new TopMenu(this._page);
	}

	get workspace() {
		return new WorkspacePom(this._page);
	}

	get scrollContainer(): Locator {
		return this._page.getByRole("region", { name: "Home", exact: true });
	}

	async getScrollTop(): Promise<number> {
		return this.scrollContainer.evaluate((el: HTMLElement) => el.scrollTop);
	}

	// A `scrollTop` write dispatches `scroll` asynchronously; waiting for it lets the app record the position first.
	async scrollTo(top: number): Promise<void> {
		await this.scrollContainer.evaluate(
			(el: HTMLElement, nextTop: number) =>
				new Promise<void>((resolve) => {
					if (Math.round(el.scrollTop) === nextTop) {
						resolve();
						return;
					}
					el.addEventListener("scroll", () => resolve(), { once: true });
					el.scrollTop = nextTop;
				}),
			top,
		);
	}

	/** Centers `target` in the home container with an exact, test-controlled `scrollTop`. */
	async scrollToCard(target: Locator): Promise<void> {
		const containerBox = await this.scrollContainer.boundingBox();
		const targetBox = await target.boundingBox();
		if (!containerBox || !targetBox) throw new Error("home page: scroll container or target is not attached");
		const currentTop = await this.getScrollTop();

		await this.scrollTo(
			Math.max(
				0,
				Math.round(
					currentTop + (targetBox.y - containerBox.y) - containerBox.height / 2 + targetBox.height / 2,
				),
			),
		);
	}
}
