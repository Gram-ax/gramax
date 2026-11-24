import { expect, type Locator, type Page } from "@playwright/test";
import { GIT_PUBLISH } from "@utils/budgets";

/** The dialog a local catalog without a title opens on "Publish catalog": its title and its repository's name. */
export class GesCloudPublishDialogPom {
	constructor(private readonly _page: Page) {}

	/** The "Publish catalog" button of the catalog's left panel, while the catalog has no storage. */
	get trigger(): Locator {
		return this._page.getByTestId("connect-storage-trigger");
	}

	get dialog(): Locator {
		return this._page.getByRole("dialog").filter({ hasText: "Set the catalog and repository names" });
	}

	get titleInput(): Locator {
		return this.dialog.getByLabel("Catalog Title");
	}

	get repositoryNameInput(): Locator {
		return this.dialog.getByLabel("Repository name");
	}

	get publishButton(): Locator {
		return this.dialog.getByRole("button", { name: "Publish", exact: true });
	}

	async open(): Promise<void> {
		await this.trigger.click();
		await expect(this.dialog).toBeVisible();
	}

	/**
	 * Publishes the catalog under `title`, with the repository name the dialog gives it, and returns that name. The
	 * dialog closes once the repository is created and the catalog pushed to it.
	 */
	async publish(title: string, beforePublish?: (repositoryName: string) => void): Promise<string> {
		await this.open();
		await this.titleInput.fill(title);
		const repositoryName = await this.repositoryNameInput.inputValue();
		beforePublish?.(repositoryName);
		await this.publishButton.click();
		await expect(this.dialog).toBeHidden({ timeout: GIT_PUBLISH });
		return repositoryName;
	}
}
