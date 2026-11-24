const TEST_TYPES: Record<string, { match: string; env?: Record<string, string> }> = {
	unit: { match: "**/*.unit.test.ts?(x)" },
	int: { match: "**/*.int.test.ts?(x)" },
	db: { match: "**/*.db.test.ts" },
	ges: { match: "**/*.ges.test.ts", env: { JEST_INCLUDE_GES: "1", NODE_TLS_REJECT_UNAUTHORIZED: "0" } },
};

// No `-u`: with it a snapshot that no longer matches is rewritten instead of failing, `--ci` or not.
const BASE_JEST_ARGS = ["--reporters=default", "--reporters=jest-junit", "--ci", "--runInBand", "--forceExit"];
const NO_SERVER_FLAGS = ["--no-server", "-n"];

export interface TestRunArgs {
	useServer: boolean;
	env: Record<string, string>;
	jestArgs: string[];
}

export const parseTestRunArgs = (argv: string[]): TestRunArgs => {
	const args = argv.filter((arg) => !NO_SERVER_FLAGS.includes(arg));
	const type = TEST_TYPES[args[0]];
	if (type) args.shift();
	// `--testMatch` is an array option: jest reads every positional after it as one more glob,
	// so it goes last to leave the caller's paths as path filters.
	const typeArgs = type ? ["--testMatch", type.match] : [];
	return {
		useServer: !argv.some((arg) => NO_SERVER_FLAGS.includes(arg)),
		env: type?.env ?? {},
		jestArgs: [...BASE_JEST_ARGS, ...args, ...typeArgs],
	};
};
