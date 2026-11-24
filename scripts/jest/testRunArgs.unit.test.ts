import { parseTestRunArgs } from "./testRunArgs";

const BASE = ["--reporters=default", "--reporters=jest-junit", "--ci", "--runInBand", "--forceExit"];
const PATH = "core/extensions/Watchers/test/CatalogFsChanged.int.test.ts";

test("runs the whole suite with the mock server when no arguments are given", () => {
	expect(parseTestRunArgs([])).toEqual({ useServer: true, env: {}, jestArgs: BASE });
});

test("passes a path to jest as a path filter when no type is given", () => {
	expect(parseTestRunArgs([PATH]).jestArgs).toEqual([...BASE, PATH]);
});

test("puts the type glob after the caller's path so jest does not read the path as one more glob", () => {
	expect(parseTestRunArgs(["int", PATH]).jestArgs).toEqual([...BASE, PATH, "--testMatch", "**/*.int.test.ts?(x)"]);
});

test("keeps the caller's options before the type glob", () => {
	expect(parseTestRunArgs(["unit", "-t", "renders", PATH]).jestArgs).toEqual([
		...BASE,
		"-t",
		"renders",
		PATH,
		"--testMatch",
		"**/*.unit.test.ts?(x)",
	]);
});

test.each(["-n", "--no-server"])("%s skips the mock server and is not passed to jest", (flag) => {
	const run = parseTestRunArgs(["unit", flag, PATH]);
	expect(run.useServer).toBe(false);
	expect(run.jestArgs).toEqual([...BASE, PATH, "--testMatch", "**/*.unit.test.ts?(x)"]);
});

test("routes the db type to its glob", () => {
	expect(parseTestRunArgs(["db"]).jestArgs).toEqual([...BASE, "--testMatch", "**/*.db.test.ts"]);
});

test("returns the ges environment for the ges type", () => {
	expect(parseTestRunArgs(["ges"]).env).toEqual({ JEST_INCLUDE_GES: "1", NODE_TLS_REJECT_UNAUTHORIZED: "0" });
});
