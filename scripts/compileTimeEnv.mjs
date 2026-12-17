/* global process */
import child_process from "child_process";
import * as fs from "fs";
import * as path from "path";
const { execSync } = child_process;

const env = {
	GRAMAX_VERSION: null,
	BUILD_VERSION: null,
	CI_COMMIT_SHA: null,
	BUGSNAG_API_KEY: null,
	PRODUCTION: null,
	BRANCH: null,
	COOKIE_SECRET: null,
	SHARE_ACCESS_TOKEN: null,
	AUTH_SERVICE_URL: null,
	DIAGRAM_RENDERER_SERVICE_URL: null,
	REVIEW_SERVICE_URL: null,
	GIT_PROXY_SERVICE_URL: null,
	CLOUD_SERVICE_URL: null,
	TELEMETRY_SERVICE_URL: null,
	GES_URL: null,
	GES_CLOUD_URL: null,
	GES_REFRESH_INTERVAL: null,
	HIDE_ERROR_CAUSE: null,
	ISSUE_TRACKER_URL: null,
};

const getBuiltInVariables = () => Object.keys(env).reduce((obj, x) => ({ ...obj, [x]: process.env[x] ?? env[x] }), {});

const parseReleaseBranch = () => {
	const branch = process.env.CI_COMMIT_BRANCH || "";
	const match = branch.match(/^release\/(\d{4})[.-](\d{1,2})$/);
	if (!match) return null;
	const year = match[1];
	const month = match[2].padStart(2, "0");
	const lastDay = new Date(Number(year), Number(month), 0).getDate();
	return { year, month, lastDay };
};

// Same rule as buildDate in .ci/build/src/util.ts, which names the images:
// today inside the release month, its first day before it, its last day after it.
export const releaseDate = ({ year, month, lastDay }, today = new Date()) => {
	const current = today.getFullYear() * 12 + today.getMonth() + 1;
	const target = Number(year) * 12 + Number(month);
	const day = current === target ? today.getDate() : current < target ? 1 : lastDay;
	return `${year}.${Number(month)}.${day}`;
};

const getVersionData = (filePath = "./gramaxVersionData.json") => {
	if (process.env.PRODUCTION && fs.existsSync(filePath)) return JSON.parse(fs.readFileSync(filePath));

	const release = parseReleaseBranch();
	let commitCount, currentDate;

	if (release) {
		const after = `${release.year}-${release.month}-01T00:00:00`;
		commitCount = execSync(`git rev-list --count --date=local --after="${after}" HEAD`, { shell: "bash" }).toString();
		currentDate = `${releaseDate(release)}\n`;
	} else {
		commitCount = execSync('git rev-list --count --date=local --after="$(date +"%Y-%m-01T00:00:00")" HEAD', {
			shell: "bash",
		}).toString();
		currentDate = execSync("date +%Y.%-m.%-d", { shell: "bash" }).toString();
	}

	const versionData = { commitCount, currentDate };
	if (process.env.PRODUCTION) fs.writeFileSync(filePath, JSON.stringify(versionData));

	return versionData;
};

const generateVersion = (platform, filePath) => {
	const { commitCount, currentDate } = getVersionData(filePath);
	const version = `${currentDate}-${platform}.${commitCount}`.replaceAll("\n", "");
	return version;
};

const setVersion = (platform) => {
	const version = generateVersion(platform);
	process.env.GRAMAX_VERSION = version;
};

const setBuildVersion = (platform) => {
	const { commitCount, currentDate } = getVersionData();
	process.env.BUILD_VERSION = `${currentDate}-${platform}.${commitCount}`.replaceAll("\n", "");
};

const dynamicModules = () => {
	const env = process.env.VITE_ENVIRONMENT;
	const otelEnv = env === "docportal" || env === "cli" ? "node" : "web";

	return {
		"@app/resolveModule/frontend": path.resolve(__dirname, "../app/resolveModule/frontend/", env),
		"@app/resolveModule/backend": path.resolve(__dirname, "../app/resolveModule/backend/", env),
		"@ext/loggers/opentelemetry/registerOtel": path.resolve(
			__dirname,
			"../core/extensions/loggers/opentelemetry/",
			otelEnv,
			"registerOtel",
		),
	};
};

export default { getBuiltInVariables, dynamicModules, setVersion, setBuildVersion, generateVersion };
