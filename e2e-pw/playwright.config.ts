import { defineConfig, devices } from "@playwright/test";

const isCI = !!process.env.PLAYWRIGHT_CI;
const isDev = !!process.env.PLAYWRIGHT_DEV;

// Worktrees run side by side and each owns a port block, so a hardcoded 6001 means the second
// checkout silently drives the first one's app. CI keeps the default and stays as it was.
const webPort = Number(process.env.GX_E2E_WEB_PORT) || 6001;
// Same for the built site the `static` project drives — `static:start` reads the same variable.
const staticPort = Number(process.env.GX_E2E_STATIC_PORT) || 6002;
// And for the portal — `docportal:start` reads the same variable.
const docportalPort = Number(process.env.GX_E2E_DOCPORTAL_PORT) || 6004;

/**
 * The stash cases that exist for their numbers rather than for a verdict: a sweep across catalog
 * sizes and a breakdown by operation. They are read by a person, and a person starts them.
 *
 * `command-measure` was a gating case at first — it carries a budget per section, so it could fail
 * on a regression instead of merely reporting one. It cannot gate from inside the MR pipeline: the
 * budgets are absolute wall-clock, and a job that lands next to another e2e run measures the
 * neighbour's load. It has reddened merge requests that changed nothing near it (!3764: `checkout`
 * at 3237 ms against 3150, in a run where every section cost about twice its usual), and its two
 * retries then fail on the UI instead, so all three attempts are lost. Here it still measures the
 * same fixture with the same budgets, on a job started by a person — which is where a number that
 * needs a quiet runner belongs.
 */
const MEASUREMENT_SPECS = ["**/stash-measure.spec.ts", "**/large-catalog.spec.ts", "**/command-measure.spec.ts"];
const webBaseURL = `${isDev ? "https" : "http"}://localhost:${webPort}`;

export default defineConfig({
	captureGitInfo: {
		commit: true,
		diff: true,
	},

	expect: {
		// Единственный потолок на обычные утверждения: по спекам локальные числа не расползаются.
		// Развилка — из develop, и она про нагрузку, а не про «медленный код»: на CI джоба делит
		// ноду с соседями и идёт вдвое медленнее без своей вины, локально не конкурирует никто.
		timeout: isCI ? 15_000 : 7000,
		// Тот же потолок для toPass: без него цикл без своего бюджета крутится до таймаута теста.
		// Операции заведомо дольше берут именованный бюджет из utils/budgets.ts на месте.
		toPass: { timeout: isCI ? 15_000 : 7000 },
		toHaveScreenshot: { animations: "disabled", caret: "hide", scale: "css", stylePath: "./utils/snapshot.css" },
	},

	// Baselines are taken in the CI image (`bun run web:snapshots`); on another OS the fonts differ and
	// a comparison there means nothing, so a local run skips it.
	ignoreSnapshots: !isCI,
	// One baseline per snapshot, no platform suffix: it is the CI image's.
	snapshotPathTemplate: "{testDir}/{testFilePath}-snapshots/{arg}{ext}",

	// `checkout-stash*` drives a real checkout+stash-apply against a shared, budget-constrained CI
	// node; retries already absorb the occasional slow one, but failing the whole 470-test job on a
	// single test that passed on its second try is a stricter bar than that suite can clear. Jobs
	// that don't carry that risk keep the strict default.
	failOnFlakyTests: isCI && !process.env.PLAYWRIGHT_ALLOW_FLAKY,

	// Fails fast when the GitLab token is unusable, instead of letting every git spec fail its own way.
	globalSetup: "./global-setup.ts",

	// Sweeps GitLab temp repos this run left behind.
	globalTeardown: "./global-teardown.ts",

	outputDir: "./report",

	// Run all tests in parallel.
	fullyParallel: true,

	// Fail the build on CI if you accidentally left test.only in the source code.
	forbidOnly: isCI,

	// Repeat each test
	repeatEach: 1,

	// Retry on CI only.
	retries: isCI ? 2 : 0,

	timeout: 60_000,

	// Opt out of parallel tests on dev server.
	workers: isDev ? 1 : Number(process.env.PLAYWRIGHT_WORKERS) || 4,

	// Reporter to use
	reporter: "list",

	use: {
		trace: "retain-on-first-failure",
		// Обе границы — из develop, по той же причине, что и expect выше. Долгие операции здесь
		// не живут: у них именованные бюджеты в `utils/budgets.ts`, а эти числа отвечают только на
		// «сколько ждём, пока станет можно» и «сколько идёт доставка документа».
		actionTimeout: isCI ? 15_000 : 10_000,
		navigationTimeout: isCI ? 15_000 : 30_000,
	},

	// Configure projects for major browsers.
	projects: [
		{
			name: "web",
			testDir: "./platforms/web/tests",
			// The stash suite lives under this testDir but is its own project — it pushes to real
			// repositories for every case and is far too slow to sit in the MR pipeline.
			testIgnore: ["**/features/git/stash/**", "**/perf/memory/**"],
			use: {
				...devices["Desktop Chrome"],
				// AppBusy belongs to the loaded application and cannot cover document transport, so
				// the document fetch needs its own bound. App readiness is still guarded by
				// BaseSharedPage.waitForLoad() afterwards -- this only has to cover the fetch.
				navigationTimeout: 10_000,
				bypassCSP: true,
				baseURL: webBaseURL,
				screenshot: "on-first-failure",
				ignoreHTTPSErrors: true,
				launchOptions: {
					args: [
						"--disable-web-security",
						"--disable-features=IsolateOrigins,site-per-process,CertVerifierBuiltinFeatureUsage",
						"--ignore-certificate-errors",
						"--ignore-certificate-errors-spki-list",
						"--allow-insecure-localhost",
						"--disable-dev-shm-usage",
						"--no-sandbox",
						"--disable-setuid-sandbox",
					],
				},
			},
		},
		{
			name: "web-enterprise",
			testDir: "./platforms/web/enterprise/tests",
			use: {
				...devices["Desktop Chrome"],
				navigationTimeout: 10_000,
				bypassCSP: true,
				baseURL: webBaseURL,
				screenshot: "on-first-failure",
				ignoreHTTPSErrors: true,
				launchOptions: {
					args: [
						"--disable-web-security",
						"--disable-features=IsolateOrigins,site-per-process,CertVerifierBuiltinFeatureUsage",
						"--ignore-certificate-errors",
						"--ignore-certificate-errors-spki-list",
						"--allow-insecure-localhost",
						"--disable-dev-shm-usage",
						"--no-sandbox",
						"--disable-setuid-sandbox",
					],
				},
			},
		},

		{
			// GES Cloud serves the web app itself, on app.gramax.com and on the subdomain of each organization;
			// the Caddy of `scripts/ges-cloud-e2e.sh` answers for all of them on this machine.
			name: "ges-cloud",
			testDir: "./platforms/web/ges-cloud/tests",
			// Each worker has a prepared organization of its own, and the tests of a file share its settings, members and
			// editor seats: files go side by side, the tests of one file one after another.
			fullyParallel: false,
			// Signing up a new user creates the organization's groups, token and tools project on the external GitLab.
			timeout: 120_000,
			use: {
				...devices["Desktop Chrome"],
				baseURL: "https://app.gramax.com",
				locale: "en-US",
				screenshot: "on-first-failure",
				ignoreHTTPSErrors: true,
				launchOptions: {
					args: [
						"--host-resolver-rules=MAP gramax.com 127.0.0.1, MAP *.gramax.com 127.0.0.1",
						"--disable-dev-shm-usage",
						"--no-sandbox",
						"--disable-setuid-sandbox",
					],
				},
			},
		},
		{
			// What a stash must not lose, and what the commands around it may cost. Every case drives a
			// real repository through checkout, pull and conflict resolution, which is slow — but what it
			// protects is a user's unpublished work and a regression nobody would notice until it shipped,
			// so it gates a merge request rather than waiting for someone to ask.
			name: "web-stash",
			testDir: "./platforms/web/tests/features/git/stash",
			// The measuring cases are their own project: they are read for their numbers, and numbers
			// that fail a pipeline teach people to rerun it rather than to read them.
			testIgnore: MEASUREMENT_SPECS,
			timeout: 180_000,
			use: {
				...devices["Desktop Chrome"],
				bypassCSP: true,
				baseURL: webBaseURL,
				screenshot: "on-first-failure",
				// Same budget locally and in CI, unlike the shared default (1200ms against 15000ms).
				// Every case here waits on a real repository, and a threshold that only bites on a
				// developer's machine makes a local run say nothing about the scheduled one — the run
				// this suite exists for. The gating suites keep the tighter local default.
				actionTimeout: 15_000,
				ignoreHTTPSErrors: true,
				launchOptions: {
					args: [
						"--disable-web-security",
						"--disable-features=IsolateOrigins,site-per-process,CertVerifierBuiltinFeatureUsage",
						"--ignore-certificate-errors",
						"--ignore-certificate-errors-spki-list",
						"--allow-insecure-localhost",
						"--disable-dev-shm-usage",
						"--no-sandbox",
						"--disable-setuid-sandbox",
					],
				},
			},
		},
		{
			// The same suite, run for its numbers: it drives the measured commands on a catalog the size
			// of a customer's and reports what they cost. Started by hand, against the change under
			// review, because that is when the numbers mean anything.
			name: "web-stash-timings",
			testDir: "./platforms/web/tests/features/git/stash",
			testMatch: MEASUREMENT_SPECS,
			timeout: 180_000,
			use: {
				...devices["Desktop Chrome"],
				bypassCSP: true,
				baseURL: webBaseURL,
				screenshot: "on-first-failure",
				// Same budget locally and in CI, unlike the shared default (1200ms against 15000ms).
				// Every case here waits on a real repository, and a threshold that only bites on a
				// developer's machine makes a local run say nothing about the scheduled one — the run
				// this suite exists for. The gating suites keep the tighter local default.
				actionTimeout: 15_000,
				ignoreHTTPSErrors: true,
				launchOptions: {
					args: [
						"--disable-web-security",
						"--disable-features=IsolateOrigins,site-per-process,CertVerifierBuiltinFeatureUsage",
						"--ignore-certificate-errors",
						"--ignore-certificate-errors-spki-list",
						"--allow-insecure-localhost",
						"--disable-dev-shm-usage",
						"--no-sandbox",
						"--disable-setuid-sandbox",
					],
				},
			},
		},

		{
			// Memory per step of a session and an open-close cycle for leaks (perf/memory). Read for its
			// numbers and started by hand: one worker, because two sessions side by side measure each other.
			name: "web-memory",
			testDir: "./platforms/web/tests/perf/memory",
			fullyParallel: false,
			use: {
				...devices["Desktop Chrome"],
				// Playwright's headless shell refuses `measureUserAgentSpecificMemory`, the only per-worker
				// breakdown; installed Chrome has it. Unset, the run still measures everything else.
				channel: process.env.GX_E2E_MEMORY_CHANNEL || undefined,
				bypassCSP: true,
				baseURL: webBaseURL,
				actionTimeout: 15_000,
				navigationTimeout: 30_000,
				launchOptions: {
					args: [
						"--disable-dev-shm-usage",
						"--no-sandbox",
						"--js-flags=--expose-gc",
						"--enable-precise-memory-info",
						"--enable-blink-features=ForceEagerMeasureMemory",
					],
				},
			},
		},

		{
			name: "static",
			testDir: "./platforms/static/tests",
			use: {
				...devices["Desktop Chrome"],
				bypassCSP: true,
				baseURL: `http://localhost:${staticPort}`,
				screenshot: "on-first-failure",
				launchOptions: {
					args: ["--disable-dev-shm-usage", "--no-sandbox", "--disable-setuid-sandbox"],
				},
			},
		},
		{
			// The DocPortal on the GES stand. Each spec starts its own server (`enterprise/docportalServer.ts`), so
			// there is no baseURL; the stand is the CI job `docportal-enterprise-e2e-pw` or `enterprise-e2e.sh`.
			name: "docportal-enterprise",
			testDir: "./platforms/docportal/tests/enterprise",
			use: {
				...devices["Desktop Chrome"],
				bypassCSP: true,
				screenshot: "on-first-failure",
				// Locally GES answers over https behind Caddy with a CA of its own.
				ignoreHTTPSErrors: true,
				launchOptions: {
					args: [
						"--ignore-certificate-errors",
						"--allow-insecure-localhost",
						"--disable-gpu",
						"--disable-dev-shm-usage",
						"--no-sandbox",
						"--disable-setuid-sandbox",
					],
				},
			},
		},
		{
			name: "docportal-prepare",
			testDir: "./platforms/docportal/prepare",
			use: {
				...devices["Desktop Chrome"],
				baseURL: `http://127.0.0.1:${docportalPort}`,
				bypassCSP: true,
				screenshot: "on-first-failure",
			},
		},
		{
			name: "docportal-memory",
			testDir: "./platforms/docportal/perf/memory",
			fullyParallel: false,
			use: {
				...devices["Desktop Chrome"],
				baseURL: `http://127.0.0.1:${docportalPort}`,
				bypassCSP: true,
				launchOptions: {
					args: ["--disable-dev-shm-usage", "--no-sandbox", "--disable-setuid-sandbox"],
				},
			},
		},
		{
			name: "docportal",
			testDir: "./platforms/docportal/tests",
			// The enterprise specs need the GES stand; they are the docportal-enterprise project.
			testIgnore: "**/tests/enterprise/**",
			dependencies: ["docportal-prepare"],
			use: {
				...devices["Desktop Chrome"],
				baseURL: `http://127.0.0.1:${docportalPort}`,
				bypassCSP: true,
				screenshot: "on-first-failure",
				launchOptions: {
					args: ["--disable-dev-shm-usage", "--no-sandbox", "--disable-setuid-sandbox"],
				},
			},
		},
	],

	webServer: isDev
		? {
				command: `PORT=${webPort} bun run --cwd ../apps/web dev`,
				port: webPort,
				reuseExistingServer: true,
				ignoreHTTPSErrors: true,
			}
		: undefined,
});
