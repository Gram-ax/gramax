const VERSION = /^v?(\d+\.\d+\.\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/;

export interface ParsedVersion {
	/** `major.minor.patch`. */
	core: string;
	/** Semver prerelease without the leading `-`; empty when absent. */
	prerelease: string;
}

/**
 * Parses a semver string (a leading `v` and surrounding whitespace are tolerated).
 * Returns null when the string is not a version.
 */
export const parseVersion = (version?: string | null): ParsedVersion | null => {
	if (!version) return null;
	const match = version.trim().match(VERSION);
	return match ? { core: match[1], prerelease: match[2] ?? "" } : null;
};

interface VersionKey {
	/** `major.minor` — for `YYYY.M.D` the release month. */
	release: string;
	/** The third core part — for `YYYY.M.D` the build day. */
	patch: number;
	build: number;
}

const NUMBER = /^\d+$/;

// A missing build number counts as 0; one that cannot be ordered (`rc1`) makes the version unusable.
const toKey = (core: string, build: string): VersionKey | null => {
	if (build !== "" && !NUMBER.test(build)) return null;
	const [major, minor, patch] = core.split(".").map(Number);
	return { release: `${major}.${minor}`, patch, build: Number(build) };
};

/**
 * Reads versions the way the desktop updater does (`is_version_differs` in
 * `apps/tauri/src-tauri/src/updater/mod.rs`): the app version `2026.10.31-tauri.45` keeps
 * only the prerelease part after its first `.` (`45`) as the build number, the GES version
 * `2026.10.31-45` keeps its prerelease as is.
 */
const appKey = ({ core, prerelease }: ParsedVersion): VersionKey | null => {
	const dot = prerelease.indexOf(".");
	return toKey(core, dot === -1 ? "" : prerelease.slice(dot + 1));
};

const gesKey = ({ core, prerelease }: ParsedVersion): VersionKey | null => toKey(core, prerelease);

/**
 * The update server answers a pinned GES version with the latest build of that release, never with
 * an older one (`get_exact_version_should_return_latest` in `crates/spa`). So the app can be moved
 * to the GES only from another release or from an older build of the same one; a newer build of
 * the GES release is what the updater itself would leave it on.
 */
const needsMoveToGes = (app: VersionKey, ges: VersionKey): boolean => {
	if (app.release !== ges.release) return true;
	if (app.patch !== ges.patch) return app.patch < ges.patch;
	return app.build < ges.build;
};

// A GES image built without APP_VERSION reports this placeholder (`bun pm version ${APP_VERSION:-0.0.0}`).
const UNSET_VERSION = "0.0.0";

export interface GesVersionModalInput {
	/** Active GES url the app is connected to, if any (`conf.activeGesUrl`). */
	activeGesUrl?: string | null;
	/** Version reported by the connected GES via the `X-Ges-Version` header. */
	gesVersion?: string | null;
	/**
	 * Version of the installed desktop bundle (Tauri `getVersion()`) — the version the updater
	 * compares and the GES `APP_VERSION` is built from. Null until it is resolved.
	 */
	appVersion?: string | null;
	/** Whether this is a production build (`conf.isProduction`): not a local, dev-server or MR test build. */
	isProduction?: boolean;
	/**
	 * Whether the build comes from a `release/*` branch (`conf.isRelease`). A nightly build from `develop`
	 * is not held to the GES version: its build number counts `develop` commits, so it does not line up
	 * with the number of a GES built from a release branch and the modal would show on every start.
	 */
	isRelease?: boolean;
}

/**
 * Decides whether the blocking GES version incompatibility modal must be shown.
 *
 * The modal is shown only in a production release build that understands it is connected to a GES
 * whose release (`year.month`) differs from the app one, or whose release is the app one but the
 * app is older (by date, then by build number). A newer app of the same release does not block.
 * When we cannot tell (no GES connection, GES unreachable, an unparseable or not yet resolved
 * version) or the build is not a release one, we do not block — nothing to reconcile.
 */
export const shouldShowGesVersionModal = ({
	activeGesUrl,
	gesVersion,
	appVersion,
	isProduction,
	isRelease,
}: GesVersionModalInput): boolean => {
	if (!isProduction || !isRelease || !activeGesUrl) return false;

	const parsedGes = parseVersion(gesVersion);
	const parsedApp = parseVersion(appVersion);
	if (!parsedGes || !parsedApp || parsedGes.core === UNSET_VERSION) return false;

	const ges = gesKey(parsedGes);
	const app = appKey(parsedApp);
	return !!ges && !!app && needsMoveToGes(app, ges);
};
