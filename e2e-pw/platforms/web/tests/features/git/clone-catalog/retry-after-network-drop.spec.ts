import { expect, type Page } from "@playwright/test";
import { GIT_CALL } from "@utils/budgets";
import { getSourceDataFromEnv } from "@utils/source";
import { gitTest as test } from "@web/fixtures/git.fixture";
import { ClonePom } from "@web/pom/clone.pom";

/**
 * A closed port. The clone's git traffic is XHR sent from the wasm worker, which neither
 * `context.setOffline` nor `page.route` reaches, so the network is cut where the app itself sets it —
 * the worker's git proxy. Every request through a closed port fails at connect, which is what the
 * reported network drop does to the requests that follow it.
 */
const DEAD_PROXY = "http://127.0.0.1:9/";

/** The message the app sends on boot to tell the wasm worker which git proxy to use. */
const setWorkerProxy = (page: Page, corsProxy: string) =>
	page.evaluate((url) => {
		(window as unknown as { wasm: Worker }).wasm.postMessage({ corsProxy: url, type: "set-proxy" });
	}, corsProxy);

const readWorkerProxy = (page: Page) => page.evaluate(async () => (await window.app!).conf.services.gitProxy.url);

/**
 * What the application reports for the clone. The card says «Waiting for the server» also before it has found
 * its operation, so only the operation tells that a failed attempt is waiting for its retry.
 */
const cloneProgressType = (page: Page, name: string): Promise<string | undefined> =>
	page.evaluate(async (catalogName) => {
		const app = await window.app!;
		// `cloneSubject` of the app: a spec cannot import its runtime code.
		const subject = JSON.stringify([app.wm.current().path(), catalogName]);
		const progress = app.operations.find("clone", subject)?.progress as { type: string } | null | undefined;
		return progress?.type;
	}, name);

// The storage has to stay connected for the whole test: the retry button is rendered only while the
// source the card points to is still resolvable.
test.use({ resetWorkspace: true, source: "env" });

const source = getSourceDataFromEnv();

/** Title from the seed tree's `.doc-root.yaml` — the card takes it once the clone has landed. */
const CATALOG_TITLE = "E2E Temp Catalog";
/** The body of the seed tree's `index.md` — see `TEMP_REPO_FILES` in `git.fixture.ts`. */
const CATALOG_BODY = "Seeded by the e2e temp repo fixture.";

/** Three retries, 3 s before each, and the attempts themselves: the card fails well within this. */
const RETRIES_RUN_OUT = 60_000;

test.describe("a clone the network dropped", () => {
	let realProxy: string;

	test.beforeEach(async ({ sharedPage }) => {
		// Read before cutting: the worker keeps no copy of the previous value to restore from.
		realProxy = await readWorkerProxy(sharedPage);
	});

	// A poisoned proxy would outlive the test: the browser context is worker-scoped and the worker
	// reads the stored value on every request.
	test.afterEach(async ({ sharedPage }) => {
		await setWorkerProxy(sharedPage, realProxy);
	});

	/**
	 * Cut before the clone starts, not during it: the seed repository is two files and lands in seconds, so
	 * there is no download to interrupt. The failure is the same either way — a git request that never
	 * connects. The repository list is a page-level request to the GitLab API, so the dialog still fills in
	 * with the git proxy dead.
	 */
	const cloneWithoutNetwork = async (clone: ClonePom, page: Page, repo: { group: string; name: string }) => {
		await setWorkerProxy(page, DEAD_PROXY);
		await clone.cloneCatalog({ group: repo.group, repo: repo.name, storage: source.domain });
		// No `waitForLoad()` from here on: the card keeps its progress bar on screen through the retries,
		// and `waitForLoad` blocks until every loader detaches.
		await expect.poll(() => cloneProgressType(page, repo.name), { timeout: GIT_CALL }).toBe("waiting-server");
		await expect(page.getByText("Waiting for the server")).toBeVisible();
	};

	test("waits for the server and finishes by itself once the network is back", async ({
		basePage,
		sharedPage,
		tempRepo,
	}) => {
		test.slow();
		const clone = new ClonePom(basePage);

		await cloneWithoutNetwork(clone, sharedPage, tempRepo);
		await setWorkerProxy(sharedPage, realProxy);

		// The retry re-runs the clone the way the user started it, so the card finishes in place — and the
		// catalog it names is the one the seed tree describes.
		await clone.openCatalog(CATALOG_TITLE);
		await expect(sharedPage.getByText(CATALOG_BODY)).toBeVisible({ timeout: GIT_CALL });
	});

	test("fails once the retries ran out, and the retry button finishes it", async ({
		basePage,
		sharedPage,
		tempRepo,
	}) => {
		test.slow();
		const clone = new ClonePom(basePage);
		// Exact: the card is a button too, and its accessible name swallows the labels of the ones inside.
		const retry = sharedPage.getByRole("button", { exact: true, name: "Load again" });

		await test.step("the card shows the error after the automatic retries", async () => {
			await cloneWithoutNetwork(clone, sharedPage, tempRepo);
			await expect(sharedPage.getByText("Error loading")).toBeVisible({ timeout: RETRIES_RUN_OUT });
			await expect(retry).toBeVisible();
		});

		await test.step("the retry button finishes the clone once the network is back", async () => {
			await setWorkerProxy(sharedPage, realProxy);
			await retry.click();

			await clone.openCatalog(CATALOG_TITLE);
			await expect(sharedPage.getByText(CATALOG_BODY)).toBeVisible({ timeout: GIT_CALL });
		});
	});

	test("the cross during the pause cancels the clone, and the card leaves without an error", async ({
		basePage,
		sharedPage,
		tempRepo,
	}) => {
		const clone = new ClonePom(basePage);
		const card = sharedPage.getByRole("button", { name: tempRepo.name });

		await cloneWithoutNetwork(clone, sharedPage, tempRepo);
		await card.getByRole("button", { name: "Cancel" }).click();

		await expect(card).toHaveCount(0, { timeout: GIT_CALL });
		await expect(sharedPage.getByText("Error loading")).toHaveCount(0);
	});
});
