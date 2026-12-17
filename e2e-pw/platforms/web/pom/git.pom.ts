import { expect, type Locator } from "@playwright/test";
import type { PlaywrightPage } from "@shared-pom/page";
import { GIT_CALL, GIT_PUBLISH, GIT_SYNC, GIT_UI, REMOTE_LIST } from "@utils/budgets";

/**
 * The git side of the catalog layout: the status bar at the bottom of the left navigation and the
 * two tabs it opens — "Branches" and "Publish". Each bottom tab is a landmark region named after
 * its own title, and only the shown one is exposed to the accessibility tree.
 */
export class GitPom {
	constructor(private _page: PlaywrightPage) {}

	get branchTrigger(): Locator {
		return this._page.getByRole("button", { name: "Current branch" });
	}

	/** By test id, not by name: the same button renames itself while the catalog holds a conflict. */
	get publishTrigger(): Locator {
		return this._page.getByTestId("publish-trigger");
	}

	get connectStorageTrigger(): Locator {
		return this._page.getByRole("button", { name: "Connect storage" });
	}

	/**
	 * By test id, not by name: a conflict puts a modal over the catalog, and Radix marks everything
	 * outside it `aria-hidden`, so a role query stops matching the button while the alert is up.
	 */
	get syncTrigger(): Locator {
		return this._page.getByTestId("sync-trigger");
	}

	/** The alert a conflicting sync raises before anything can be resolved. */
	get syncConflictAlert(): Locator {
		return this._page.getByRole("alertdialog").filter({ hasText: "Failed to synchronize changes" });
	}

	/**
	 * The question opening a catalog asks when the remote is ahead and a local change keeps the app from
	 * pulling on its own (`PullHandler`).
	 */
	get syncPrompt(): Locator {
		return this._page.getByRole("alertdialog", { name: "Synchronize changes?" });
	}

	/**
	 * The resolver dialog this feature replaced. Nothing opens it any more — an article is decided in
	 * itself and a file that is not an article in its own view — and the specs assert it stays hidden.
	 */
	get conflictResolver(): Locator {
		return this._page.getByRole("dialog", { name: "Resolve conflict" });
	}

	get publishTab(): Locator {
		return this._page.getByRole("dialog", { name: "Publish", exact: true });
	}

	get branchTab(): Locator {
		return this._page.getByRole("dialog", { name: "Branches", exact: true });
	}

	/** The main part of the publish button: it stays in place and only disables while the publish runs. */
	get publishButton(): Locator {
		return this.publishTab.getByTestId("publish-main");
	}

	get commitMessageInput(): Locator {
		// The publish panel renders through a portal, outside the status-bar region.
		return this._page.getByRole("textbox", { name: "Comment" });
	}

	get noChanges(): Locator {
		return this.publishTab.getByText("No changes", { exact: true });
	}

	/**
	 * Fills the "Connect storage" dialog of a catalog that has no remote yet. The repository name is
	 * not asked for — it is the catalog name, so the repo ends up at `<group>/<catalog name>`.
	 */
	async connectStorage({ storage, group }: { storage: string; group: string }): Promise<void> {
		await this.connectStorageTrigger.click();

		const modal = this._modal();
		await expect(modal).toBeVisible();

		await modal.getByRole("combobox", { name: "Storage" }).click();
		await this._page.getByRole("option", { name: storage, exact: true }).click();

		await modal.getByRole("combobox", { name: "Group" }).click();
		await this._page.getByPlaceholder("Find").fill(group);
		await this._page.getByRole("option", { name: group, exact: true }).click({ timeout: REMOTE_LIST });

		await modal.getByRole("button", { name: "Add" }).click();
	}

	/**
	 * The trigger keeps the branch name as its text; its accessible name stays "Current branch".
	 *
	 * `timeout` is a way out for the callers that wait on a git action rather than on a render — the
	 * default is the ceiling for a label that only has to catch up with the app.
	 */
	async assertCurrentBranch(name: string, timeout = GIT_UI): Promise<void> {
		await expect(this.branchTrigger).toHaveText(name, { timeout });
	}

	async openBranches(): Promise<void> {
		// The status bar is torn down and rebuilt whenever a git action navigates (`BranchActions`
		// pushes a new path as soon as the checkout answers), so the trigger can be missing for a
		// moment through no fault of the caller. Wait for it rather than let `actionTimeout` decide.
		await expect(this.branchTrigger).toBeVisible({ timeout: GIT_CALL });
		if (!(await this.branchTab.isVisible())) await this.branchTrigger.click();
		await expect(this.branchTab).toBeVisible();
	}

	async closeBranches(): Promise<void> {
		if (await this.branchTab.isVisible()) await this.branchTrigger.click();
		await expect(this.branchTab).toBeHidden();
	}

	/**
	 * The checkout button filling a row of the branch list. The branch the catalog is currently on
	 * is never listed.
	 *
	 * A row holds two sibling buttons — this one and the "..." menu — which cannot nest, so neither
	 * can scope the other. Each is named after its own branch instead.
	 */
	branchItem(name: string): Locator {
		return this.branchTab.getByTestId("branch-row").filter({ has: this._page.getByText(name, { exact: true }) });
	}

	/** The "..." menu of a row, named per branch so rows stay tellable apart. */
	branchMenuTrigger(name: string): Locator {
		return this.branchTab.getByRole("button", {
			name: `Branch actions: ${name}`,
			exact: true,
		});
	}

	/** The dialog asking whether unpublished changes travel with a checkout. */
	get transferDialog(): Locator {
		return this._page.getByRole("alertdialog").filter({ hasText: "Transfer changes to" });
	}

	/** The dialog a checkout gets instead when transferring is switched off and there is something to carry. */
	get blockedDialog(): Locator {
		return this._page.getByRole("alertdialog").filter({ hasText: "Can't switch branch" });
	}

	/** Turns "Transfer changes between branches" in the "..." menu of the branches panel on or off. */
	async setTransferChanges(enabled: boolean): Promise<void> {
		await this.openBranches();
		await this._page.getByTestId("branch-checkout-settings").click();
		const transferSwitch = this._page.getByRole("switch", { name: "Transfer changes between branches" });
		await expect(transferSwitch).toBeVisible();
		if ((await transferSwitch.isChecked()) !== enabled) await transferSwitch.click();
		if (enabled) await expect(transferSwitch).toBeChecked();
		else await expect(transferSwitch).not.toBeChecked();
		await this._page.keyboard.press("Escape");
		await expect(transferSwitch).toBeHidden();
	}

	async assertBranchListed(name: string): Promise<void> {
		await this.openBranches();
		await expect(this.branchItem(name)).toBeVisible({ timeout: GIT_UI });
	}

	async assertBranchNotListed(name: string): Promise<void> {
		await this.openBranches();
		await expect(this.branchItem(name)).toHaveCount(0, { timeout: GIT_UI });
	}

	/** Creates a branch off the current one and checks out onto it. */
	async createBranch(name: string): Promise<void> {
		await this.openBranches();
		await this.branchTab.getByTestId("create-branch").click();

		// The field is mounted by the click above, not present beforehand.
		const input = this.branchTab.getByPlaceholder("Enter branch name");
		await expect(input).toBeVisible({ timeout: GIT_UI });
		await input.click();
		await input.fill(name);

		await this.branchTab.getByTestId("create-branch-submit").click();

		// Twice the label's own ceiling, because what is being waited on is not the label. The status
		// bar only shows the new branch once `BranchUpdaterService.updateBranch` answers
		// (`core/extensions/git/actions/Branch/components/BranchTab.tsx:58`), and that call sits behind
		// whatever the catalog is doing against the remote — on the measured catalog of 3446 files the
		// branch appeared 31 s after the click, with an `info/refs` in flight for the whole of it
		// (job 1890800, and the same signature in 1884988). Thirty seconds is that stall almost exactly,
		// so the wait was losing to it by a second and taking a 29-minute job down with it.
		await this.assertCurrentBranch(name, 60_000);
	}

	/**
	 * Clicks the row of `name` in the branch list and stops there: what the click leads to — a
	 * dialog, a refusal, the checkout itself — is the caller's to assert.
	 *
	 * The list is fetched after the panel opens, so the row is waited for rather than clicked blind.
	 */
	async startCheckout(name: string): Promise<void> {
		await this.openBranches();
		await expect(this.branchItem(name)).toBeVisible({ timeout: GIT_UI });
		await this.branchItem(name).click({ timeout: GIT_UI });
	}

	/**
	 * Checks out `name` and waits for the app to come back.
	 *
	 * The click is made once and never retried: the app pushes a new path as soon as the checkout
	 * answers, so a click that reports a timeout may still have been delivered.
	 *
	 * Both endings count as a landed checkout — the status bar showing the new branch, or the stash
	 * conflict dialog, which stands on the new branch with the label hidden behind it.
	 */
	async switchBranch(name: string): Promise<void> {
		await this.startCheckout(name);

		const checkoutDialog = this.transferDialog;
		await expect(async () => {
			if (await checkoutDialog.isVisible()) return;
			await expect(this.branchTrigger).toHaveText(name, { timeout: 2000 });
		}).toPass({ timeout: GIT_UI });

		if (await checkoutDialog.isVisible())
			await checkoutDialog.getByRole("button", { name: "Transfer", exact: true }).click();

		await expect(async () => {
			if (await this.syncConflictAlert.isVisible()) return;
			await expect(this.branchTrigger).toHaveText(name, { timeout: 2000 });
		}).toPass({ timeout: GIT_UI });
	}

	async deleteBranch(name: string): Promise<void> {
		await this._openBranchMenu(name);
		await this._page.getByRole("menuitem", { name: "Delete" }).click();

		const confirm = this._page.getByRole("alertdialog");
		await expect(confirm.getByText("Delete branch?")).toBeVisible();
		await confirm.getByRole("button", { name: "Continue" }).click();
		await expect(confirm).toBeHidden({ timeout: GIT_CALL });
	}

	/** Merges the branch the catalog is on into `target` and checks out `target`. */
	async mergeCurrentInto(target: string, opts?: { deleteAfterMerge?: boolean }): Promise<void> {
		await this._openBranchMenu(target);
		await this._page.getByRole("menuitem", { name: "Instant merge" }).click();

		const modal = this._modal();
		await expect(modal.getByText("Merge branches").first()).toBeVisible();

		if (opts?.deleteAfterMerge) {
			await modal.getByText("Delete branch after merge").click();
			await expect(modal.getByRole("checkbox").first()).toBeChecked();
		}

		await modal.getByRole("button", { name: "Merge" }).click();
	}

	/**
	 * Opens "Create merge request" from the row of `target`, names the approvers by email and creates the request.
	 * It stays a local draft until the next publish.
	 */
	async createMergeRequest(target: string, approverEmails: string[]): Promise<void> {
		await this._openBranchMenu(target);
		await this._page.getByRole("menuitem", { name: "Create merge request" }).click();

		const dialog = this._page.getByRole("dialog", { name: "Create merge request" });
		await expect(dialog).toBeVisible();
		const approverInput = dialog.getByPlaceholder(/^(Add user|Enter an email and press Enter)$/);
		// Without GES the reviewers are picked from the repository's commit authors, not typed in.
		const authorPicker = dialog.getByRole("button", { name: "Add user" });
		for (const email of approverEmails) {
			await expect(authorPicker.or(approverInput)).toBeVisible({ timeout: GIT_UI });
			if (await authorPicker.isVisible()) {
				await authorPicker.click();
				await this._page.getByRole("menuitemcheckbox", { name: email }).click();
				await this._page.keyboard.press("Escape");
				continue;
			}
			await approverInput.fill(email);
			await approverInput.press("Enter");
			await expect(dialog.getByText(email, { exact: true })).toBeVisible();
		}

		await dialog.getByRole("button", { name: "Create request" }).click();
		await expect(dialog).toBeHidden({ timeout: GIT_CALL });
	}

	/**
	 * Opens "Create merge request" from the row of `target` without Gramax Enterprise Server, where approvers are
	 * picked from the repository's commit authors: takes the first of them and creates the request.
	 */
	async createMergeRequestWithCommitAuthor(target: string): Promise<void> {
		await this._openBranchMenu(target);
		await this._page.getByRole("menuitem", { name: "Create merge request" }).click();

		const dialog = this._page.getByRole("dialog", { name: "Create merge request" });
		await expect(dialog).toBeVisible();
		await dialog.getByRole("button", { name: "Add user" }).click();
		await this._page.getByRole("menuitemcheckbox").first().click();
		await this._page.keyboard.press("Escape");

		await dialog.getByRole("button", { name: "Create request" }).click();
		await expect(dialog).toBeHidden({ timeout: GIT_CALL });
	}

	async openPublish(): Promise<void> {
		// The trigger is live before the tab can mount, so a click can land with nothing to show for
		// it. Retry the pair rather than the assertion alone — and keep the click's own budget well
		// under the loop's, so a stuck attempt gives up in time for the next one.
		await expect(async () => {
			if (!(await this.publishTab.isVisible())) {
				// Wait for the trigger instead of swinging blind: a click would otherwise sit out the
				// actionTimeout and burn the whole attempt on a button that was a fraction of a second
				// away. The click keeps a ceiling of its own, from develop: an attempt that gets stuck
				// has to give up before the retry cycle ends.
				await expect(this.publishTrigger).toBeVisible({ timeout: 2000 });
				await this.publishTrigger.click({ timeout: 5000 });
			}
			// The bound on one attempt inside the toPass below: without it the first attempt eats the whole
			// retry budget.
			await expect(this.publishTab).toBeVisible({ timeout: 2000 });
		}).toPass({ timeout: GIT_UI });
	}

	async closePublish(): Promise<void> {
		if (await this.publishTab.isVisible()) await this.publishTrigger.click();
		await expect(this.publishTab).toBeHidden();
	}

	/**
	 * Commits and pushes everything the publish tab lists. The tab closes once the push is done.
	 * Without a message the one Gramax offers is published.
	 */
	async publish(message?: string): Promise<void> {
		await this.openPublish();

		if (message !== undefined) {
			const wasExtended = await this.setDiffExtendedMode(true);
			await expect(this.commitMessageInput).toBeEnabled({ timeout: GIT_CALL });
			await this.commitMessageInput.fill(message);
			if (!wasExtended) await this.setDiffExtendedMode(false);
		}

		await expect(this.publishButton).toBeEnabled({ timeout: GIT_CALL });
		await this.publishButton.click();

		await expect(this.publishTab).toBeHidden({ timeout: GIT_PUBLISH });
	}

	async assertNothingToPublish(): Promise<void> {
		await this.openPublish();
		await expect(this.noChanges).toBeVisible({ timeout: GIT_CALL });
	}

	/**
	 * Starts a sync without waiting for it to finish.
	 *
	 * For the flows where the sync opens a dialog and the test answers it before asserting anything else.
	 */
	async clickSync(): Promise<void> {
		await expect(this.syncTrigger).toBeVisible({ timeout: GIT_CALL });
		// The app may have asked for the same sync first: `PullHandler` opens on its own as soon as the
		// remote moves ahead of a catalog that has local changes, and its modal takes the clicks the
		// toolbar button would get. Answering it runs the sync the caller asked for.
		if (await this.syncPrompt.isVisible()) return this.confirmSyncPrompt();
		await this.syncTrigger.click();
	}

	/**
	 * Pulls, and pushes back whatever the pull left to push.
	 *
	 * Waiting on the spinner rather than on the outcome is deliberate: a sync ends in three different
	 * places — a page reload on success, a conflict alert, or an error toast — and the only thing all
	 * three share is that the icon stops turning. What happened next is the caller's to assert.
	 *
	 * The button says the same as the icon: `aria-busy` is set from the `sync` hold for as long as it
	 * turns. The wait sees it raised first — waiting only for it to drop passes before the sync starts.
	 *
	 * A conflict does not hold it up: `_onFinish` only opens the conflict modal and returns, so
	 * `finish` fires and the icon stops while the alert is still on screen.
	 */
	async sync(): Promise<void> {
		await this.clickSync();
		await expect(this.syncTrigger).toHaveAttribute("aria-busy", "true");
		await expect(this.syncTrigger).toHaveAttribute("aria-busy", "false", { timeout: GIT_SYNC });
	}

	/** Agrees to the sync opening the catalog asked for; it runs the same sync as the toolbar button. */
	async confirmSyncPrompt(): Promise<void> {
		await expect(this.syncPrompt).toBeVisible({ timeout: GIT_CALL });
		await this.syncPrompt.getByRole("button", { name: "Synchronize" }).click();
		await expect(this.syncPrompt).toBeHidden();
	}

	/**
	 * Moves from the "Failed to synchronize changes" alert into the publish panel.
	 *
	 * There is no separate resolver dialog any more: an article is decided in itself, and a file that
	 * is not an article is opened from this panel into its own side-by-side view.
	 */
	async openSyncConflictResolver(): Promise<void> {
		await expect(this.syncConflictAlert).toBeVisible({ timeout: GIT_PUBLISH });
		await this.syncConflictAlert.getByRole("button", { name: "Resolve conflict" }).click();
		await expect(this.publishTab).toBeVisible({ timeout: GIT_PUBLISH });
	}

	/** Declines the conflict alert, which is what runs the abort path on the backend. */
	async abortConflict(): Promise<void> {
		await expect(this.syncConflictAlert).toBeVisible({ timeout: GIT_PUBLISH });
		await this.syncConflictAlert.getByRole("button", { name: "Cancel" }).click();
		await expect(this.syncConflictAlert).toBeHidden({ timeout: GIT_PUBLISH });
	}

	/**
	 * Advanced mode lists article resources as their own rows and shows the commit message box.
	 * The switch is persisted across pages, so it is set rather than flipped; returns the state it had.
	 */
	async setDiffExtendedMode(on: boolean): Promise<boolean> {
		const trigger = this.publishTab.getByTestId("diff-extended-mode-trigger");
		const menu = this._page.getByRole("menu", { name: "Actions" });
		const item = menu.getByRole("menuitem", { name: "Advanced mode" });
		const toggle = item.getByRole("switch");

		// The menu closes as soon as the focus leaves it, and the app moves the focus by itself right after
		// an operation: the article editor re-created after a conflict answer took it while the menu was
		// open (job 2366684), and the click went to an item already gone. Open and set it as a pair.
		let was: boolean | undefined;
		await expect(async () => {
			if (!(await menu.isVisible())) await trigger.click({ timeout: 5000 });
			const checked = (await toggle.getAttribute("aria-checked", { timeout: 2000 })) === "true";
			was ??= checked;
			if (checked !== on) await item.click({ timeout: 2000 });
			await expect(toggle).toHaveAttribute("aria-checked", String(on), { timeout: 2000 });
		}).toPass({ timeout: GIT_UI });

		// An open menu hides the whole tab from the accessibility tree, and under load one Escape has
		// been seen to leave it open. Retry the pair, as `openPublish` does.
		await expect(async () => {
			if (await menu.isVisible()) await this._page.keyboard.press("Escape");
			await expect(menu).toBeHidden({ timeout: 2000 });
		}).toPass({ timeout: GIT_UI });
		return was === true;
	}

	private _modal(): Locator {
		return this._page.getByTestId("modal");
	}

	private async _openBranchMenu(name: string): Promise<void> {
		await this.openBranches();

		const item = this.branchItem(name);
		await expect(item).toBeVisible({ timeout: GIT_UI });
		// The "..." only fades in while its row is hovered.
		await item.hover();
		await this.branchMenuTrigger(name).click();
	}
}
