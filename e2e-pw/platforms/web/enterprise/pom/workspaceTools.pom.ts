import { expect, type Locator, type Page } from "@playwright/test";
import { HOVER_REVEAL } from "@utils/budgets";
import type { ArticleEditorPom } from "@web/pom/editor.pom";

export type ToolsType = "fragment" | "template" | "skill";

const PANEL_TITLE: Record<ToolsType, string> = { fragment: "Fragments", template: "Templates", skill: "Skills" };

const CREATE_BUTTON: Record<ToolsType, string> = {
	fragment: "create-fragment",
	template: "create-template",
	skill: "create-agent-skill",
};

/** The item under the list that opens the panel of the same kind; the skills menu names it, the others carry an id. */
const manageItem = (scope: Page | Locator, type: ToolsType): Locator =>
	type === "skill"
		? scope.getByRole("menuitem", { name: "Manage skills" })
		: scope.getByTestId(type === "fragment" ? "manage-fragments" : "manage-templates");

/** One attempt inside a `toPass` loop: a property of the loop, not of the operation. */
const ONE_ATTEMPT = 2_000;

/** A tools tree as the panel and the picker draw it: `workspace-tools-node-<id>`. */
class ToolsTree {
	constructor(protected _root: Locator) {}

	get tree(): Locator {
		return this._root.getByTestId("workspace-tools-tree");
	}

	node(id: string): Locator {
		return this._root.getByTestId(`workspace-tools-node-${id}`);
	}
}

/** The Fragments / Templates / Skills floating panel with its Catalog | Workspace switch (seam 6). */
export class ToolsPanelPom extends ToolsTree {
	constructor(
		page: Page,
		readonly type: ToolsType,
	) {
		super(page.getByRole("dialog", { name: PANEL_TITLE[type] }));
	}

	get panel(): Locator {
		return this._root;
	}

	get scopeCatalog(): Locator {
		return this._root.getByRole("tab", { name: "Catalog" });
	}

	get scopeWorkspace(): Locator {
		return this._root.getByRole("tab", { name: "Workspace" });
	}

	get search(): Locator {
		return this._root.getByRole("textbox");
	}

	get createButton(): Locator {
		return this._root.getByTestId(CREATE_BUTTON[this.type]);
	}

	async switchTo(scope: "catalog" | "workspace"): Promise<void> {
		const toggle = scope === "catalog" ? this.scopeCatalog : this.scopeWorkspace;
		await toggle.click();
		await expect(toggle).toHaveAttribute("aria-selected", "true");
	}

	/** A tool's title opens it in the tools catalog; the panel offers a workspace tool nothing else. */
	async open(id: string): Promise<void> {
		await this.node(id).click();
	}

	/** A folder's chevron opens and closes it, as in the navigation; its title opens the folder's own tool. */
	async setFolder(id: string, expanded: boolean): Promise<void> {
		const chevron = this._root
			.getByTestId(`workspace-tools-row-${id}`)
			.getByRole("button", { name: /^(Expand|Collapse)$/ });
		if ((await chevron.getAttribute("aria-expanded")) !== String(expanded)) await chevron.click();
		await expect(chevron).toHaveAttribute("aria-expanded", String(expanded));
	}
}

/**
 * The insert-fragment submenu, the breadcrumb's template dropdown and the chat's skills submenu: Catalog list,
 * Workspace tree, one manage item (seam 7, 8).
 */
export class ToolsPickerPom extends ToolsTree {
	constructor(
		page: Page,
		readonly type: ToolsType,
	) {
		super(page.getByTestId(/^(sub-content|dropdown-content)$/).filter({ has: manageItem(page, type) }));
	}

	get menu(): Locator {
		return this._root;
	}

	get groupCatalog(): Locator {
		return this._root.getByTestId("picker-group-catalog");
	}

	get groupWorkspace(): Locator {
		return this._root.getByTestId("picker-group-workspace");
	}

	get search(): Locator {
		return this._root.getByPlaceholder(/^Find /);
	}

	get manage(): Locator {
		return manageItem(this._root, this.type);
	}

	/** The menu item around a tool's row: it, not the row, says whether the tool can be chosen. */
	private _item(id: string): Locator {
		// An inner locator of `has` is resolved inside the item, so it names the row alone, not the path to it.
		return this._root
			.getByRole("menuitem")
			.filter({ has: this._root.page().getByTestId(`workspace-tools-node-${id}`) });
	}

	async assertSelectable(id: string): Promise<void> {
		await expect(this._item(id)).toBeVisible();
		await expect(this._item(id)).not.toHaveAttribute("aria-disabled", "true");
	}

	/**
	 * A tool with nested ones is a folder: its row opens and closes it, and the menu stays open. The submenu draws its
	 * rows again when the tools state refreshes, and a click on a row just replaced is lost, so it clicks until the
	 * folder is in the wanted state — never twice once it is.
	 */
	async setFolder(id: string, expanded: boolean): Promise<void> {
		const wanted = String(expanded);
		await expect(async () => {
			if ((await this._item(id).getAttribute("aria-expanded", { timeout: ONE_ATTEMPT })) !== wanted)
				await this._item(id).click({ timeout: ONE_ATTEMPT });
			await expect(this._item(id)).toHaveAttribute("aria-expanded", wanted, { timeout: ONE_ATTEMPT });
		}).toPass({ timeout: HOVER_REVEAL });
	}

	async assertFolder(id: string, expanded: boolean): Promise<void> {
		await expect(this._item(id)).toHaveAttribute("aria-expanded", String(expanded));
		await expect(this._item(id)).not.toHaveAttribute("aria-disabled", "true");
	}

	/** Greyed, yet reachable from the keyboard, which reads the reason from `aria-describedby`. */
	async assertInactive(id: string): Promise<void> {
		await expect(this._item(id)).toBeVisible();
		await expect(this._item(id)).toHaveAttribute("aria-disabled", "true");
		await expect(this._item(id)).toHaveAccessibleDescription(/\S/);
	}

	get unpublishedDot(): Locator {
		return this._root.getByRole("img", { name: "Unpublished changes" });
	}

	/**
	 * The menu opened before the page knew the workspace tools draws the catalog's list alone, then replaces it
	 * with the two groups once it does; a click in between lands on a detached item.
	 */
	async assertDrawn(): Promise<void> {
		await expect(this.groupWorkspace).toBeVisible();
	}

	/**
	 * Picks a workspace tool. The submenu draws its rows again when the tools state refreshes in the background,
	 * and a click on a row that has just been replaced is lost, so the pick is retried until the menu closes.
	 */
	async choose(id: string): Promise<void> {
		await expect(async () => {
			if (await this.menu.isVisible()) await this.node(id).click({ timeout: ONE_ATTEMPT });
			await expect(this.menu).toBeHidden({ timeout: ONE_ATTEMPT });
		}).toPass({ timeout: HOVER_REVEAL });
	}

	/** Shows the dot's tooltip; under load the submenu draws its items again now and then, taking the pointer's target. */
	/** The dot's own tooltip: a row's tooltip, such as a long title's, may show on the way to the dot. */
	get unpublishedTooltip(): Locator {
		return this.menu.page().getByRole("tooltip").filter({ hasText: "unpublished changes" });
	}

	/**
	 * Hovers the dot and moves across it, as a hand does. A pointer that only jumps there from a row whose tooltip is
	 * open leaves that tooltip waiting for the pointer to move on, and no other tooltip opens meanwhile.
	 */
	async hoverUnpublishedDot(): Promise<void> {
		const mouse = this.menu.page().mouse;
		await expect(async () => {
			await this.unpublishedDot.hover({ timeout: ONE_ATTEMPT });
			const box = await this.unpublishedDot.boundingBox({ timeout: ONE_ATTEMPT });
			if (box) await mouse.move(box.x + box.width * 0.75, box.y + box.height / 2, { steps: 3 });
			await expect(this.unpublishedTooltip).toBeVisible({ timeout: ONE_ATTEMPT });
		}).toPass({ timeout: HOVER_REVEAL });
	}

	catalogItem(title: string): Locator {
		return this._root.getByRole("menuitem", { name: title, exact: true });
	}

	/**
	 * The catalog's own item, where a workspace tool may carry the same title. Found by its title text: a catalog
	 * skill's row is also named by its actions button.
	 */
	catalogGroupItem(title: string): Locator {
		const titled = this._root.page().getByText(title, { exact: true });
		return this.groupCatalog.getByRole("menuitem").filter({ has: titled });
	}

	/** A workspace tool's row, looked for in the Workspace group alone. */
	workspaceGroupNode(id: string): Locator {
		return this.groupWorkspace.getByTestId(`workspace-tools-node-${id}`);
	}

	/** Opens the insert-fragment submenu from the editor's block menu. */
	static async openFragments(page: Page, editor: ArticleEditorPom): Promise<ToolsPickerPom> {
		const picker = new ToolsPickerPom(page, "fragment");
		await editor.clickToolbar("semiBlocks");
		await expect(async () => {
			await page.getByTestId("fragments-menu").hover({ timeout: ONE_ATTEMPT });
			await expect(picker.manage).toBeVisible({ timeout: ONE_ATTEMPT });
		}).toPass({ timeout: HOVER_REVEAL });
		await picker.assertDrawn();
		return picker;
	}

	/** Opens the template picker from the open article's breadcrumb. */
	static async openTemplates(page: Page): Promise<ToolsPickerPom> {
		const picker = new ToolsPickerPom(page, "template");
		await page.getByTestId("article-templates").click();
		await expect(picker.manage).toBeVisible();
		await picker.assertDrawn();
		return picker;
	}
}

/** The feature's client root (seam 12) and its entry points in the account and catalog menus (seam 8). */
export class WorkspaceToolsPom {
	constructor(private _page: Page) {}

	/** The spinner of the home page status icon: it shows once a load outlasts a second. */
	get loadingIndicator(): Locator {
		// biome-ignore lint/plugin: the icon exposes its state only as data-status; its name is the status text
		return this._page.locator('[data-testid="home-status"][data-status="loading"]');
	}

	/** A failed update of the tools on disk stays as the status icon in its warning state, whatever its reason, and raises no dialog. */
	get updateFailedIcon(): Locator {
		// biome-ignore lint/plugin: the icon exposes its state only as data-status; its name is the status text
		return this._page.locator('[data-testid="home-status"][data-status="warning"]');
	}

	/** What the warning icon opens on click: the reason, the shown versions and what the user can do. */
	get updateFailedDetails(): Locator {
		return this._page.getByTestId("home-status-details");
	}

	get errorModal(): Locator {
		return this._page.getByRole("alertdialog", { name: "Failed to load shared materials" });
	}

	get errorGoto(): Locator {
		return this.errorModal.getByRole("button", { name: "Open shared materials" });
	}

	get errorReload(): Locator {
		return this.errorModal.getByRole("button", { name: "Reload" });
	}

	get errorClose(): Locator {
		return this.errorModal.getByRole("button", { name: "Close" });
	}

	/** Every failed clone raises the dialog anew, so it is closed until it stays closed. */
	async closeErrorModal(): Promise<void> {
		await expect(async () => {
			if (await this.errorModal.isVisible()) await this.errorClose.click({ timeout: ONE_ATTEMPT });
			await expect(this.errorModal).toBeHidden({ timeout: ONE_ATTEMPT });
		}).toPass({ timeout: HOVER_REVEAL });
	}

	get reloadConfirm(): Locator {
		return this._page.getByRole("alertdialog", { name: "Reload the shared materials?" });
	}

	get reloadConfirmButton(): Locator {
		return this.reloadConfirm.getByRole("button", { name: "Reload" });
	}

	/** A reload refused before it deleted anything: told on every request. */
	get reloadRefused(): Locator {
		return this._page.getByRole("alertdialog", { name: "Could not reload the shared materials" });
	}

	get reloadRefusedClose(): Locator {
		return this.reloadRefused.getByRole("button", { name: "Close" });
	}

	get accountItem(): Locator {
		return this._page.getByRole("menuitem", { name: "Shared materials" });
	}

	get catalogMenu(): Locator {
		return this._page.getByRole("menu").filter({ hasText: "Catalog actions" });
	}

	get catalogOpenItem(): Locator {
		return this.catalogMenu.getByRole("menuitem", { name: "Shared materials" });
	}

	get catalogReloadItem(): Locator {
		return this.catalogMenu.getByRole("menuitem", { name: "Reload" });
	}

	async openAccountMenu(): Promise<void> {
		await this._page.getByRole("button", { name: "Account" }).click();
		await expect(this._page.getByRole("menu")).toBeVisible();
	}

	async openFromAccountMenu(): Promise<void> {
		await this.openAccountMenu();
		await this.accountItem.click();
	}

	async openCatalogMenu(): Promise<void> {
		await this._page.getByTestId("catalog-actions").click();
		await expect(this.catalogMenu).toBeVisible();
	}

	async reloadFromCatalogMenu(): Promise<void> {
		await this.openCatalogMenu();
		await expect(this.catalogReloadItem).toBeVisible();
		await this.catalogReloadItem.click();
	}
}
