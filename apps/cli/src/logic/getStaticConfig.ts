import type { AppConfig } from "@app/config/AppConfig";
import type { StaticConfig } from "./initialDataUtils/types";

/**
 * The configuration a static site carries in every page, so anyone can read it. Each field is named here instead of
 * spreading the server's configuration: a new field of `AppConfig` fails the type check until someone decides whether
 * it is public. The objects of the credentials stay, empty as in a build without them, because the browser code reads
 * their fields. `tokens.cookie` stays too: the CLI generates it for each build, it is no secret of anyone's.
 */
export const getStaticConfig = (
	config: AppConfig,
	publicFields: Pick<StaticConfig, "features" | "portalAi">,
): StaticConfig => ({
	version: config.version,
	buildVersion: config.buildVersion,
	isRelease: config.isRelease,
	isReadOnly: config.isReadOnly,
	isProduction: config.isProduction,
	disableSeo: config.disableSeo,
	hideErrorCause: config.hideErrorCause,
	bugsnagApiKey: config.bugsnagApiKey,
	// Paths of the machine that builds the site: `hydrate.tsx` sets the browser's own before anything reads them.
	paths: undefined,
	mail: { user: "", password: "" },
	admin: { login: null, password: null },
	tokens: { share: null, cookie: config.tokens.cookie, healthcheck: null },
	services: config.services,
	enterprise: config.enterprise,
	enterpriseCloud: config.enterpriseCloud,
	metrics: config.metrics,
	logo: config.logo,
	search: config.search,
	allowedGramaxUrls: config.allowedGramaxUrls,
	versioning: { enabled: false },
	forceUiLangSync: config.forceUiLangSync,
	staticSiteCopyUrl: config.staticSiteCopyUrl,
	// Where the app sends a recorded session: a static site records none.
	telemetryUrl: null,
	...publicFields,
});
