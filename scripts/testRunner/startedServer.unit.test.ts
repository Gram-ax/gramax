import type { ProcessInfo } from "./processes";
import { judgeStartedServer } from "./startedServer";

const FIXTURES = "/work/core/extensions/git/test/fixtures";

const listener = (fields: Partial<ProcessInfo>): ProcessInfo => ({
	pid: 101,
	ppid: 100,
	command: "node /work/node_modules/git-http-mock-server/bin.js",
	cwd: FIXTURES,
	...fields,
});

const servesOurFixtures = (proc: ProcessInfo) => proc.cwd === FIXTURES;

describe("judgeStartedServer", () => {
	test("our own mock server is ours", () => {
		expect(judgeStartedServer(true, [listener({})], servesOurFixtures)).toEqual({ kind: "ours" });
	});

	test("a mock server whose directory cannot be read counts as ours", () => {
		expect(judgeStartedServer(true, [listener({ cwd: null })], servesOurFixtures)).toEqual({ kind: "ours" });
	});

	test("another checkout's mock server is foreign", () => {
		const other = listener({ cwd: "/elsewhere/core/extensions/git/test/fixtures" });
		expect(judgeStartedServer(true, [other], servesOurFixtures)).toEqual({ kind: "foreign", listener: other });
	});

	test("another program is foreign", () => {
		const python = listener({ command: "python3 -m http.server 8174", cwd: "/tmp" });
		expect(judgeStartedServer(true, [python], servesOurFixtures)).toEqual({ kind: "foreign", listener: python });
	});

	test("a known foreign owner wins over an unreadable one", () => {
		const python = listener({ pid: 7, command: "python3 -m http.server 8174" });
		const unreadable = listener({ pid: 8, command: null, cwd: null });
		expect(judgeStartedServer(true, [unreadable, python], servesOurFixtures)).toEqual({
			kind: "foreign",
			listener: python,
		});
	});

	test("a port that answers while no listener can be mapped to a process is unattributed", () => {
		expect(judgeStartedServer(true, [], servesOurFixtures)).toEqual({ kind: "unattributed" });
	});

	test("a listener whose command line cannot be read is unattributed", () => {
		expect(judgeStartedServer(true, [listener({ command: null, cwd: null })], servesOurFixtures)).toEqual({
			kind: "unattributed",
		});
	});

	test("a platform that cannot list listeners leaves an answering port unattributed", () => {
		expect(judgeStartedServer(true, null, servesOurFixtures)).toEqual({ kind: "unattributed" });
	});

	test("a silent port with nothing listening is not listening yet", () => {
		expect(judgeStartedServer(false, [], servesOurFixtures)).toEqual({ kind: "not-listening" });
		expect(judgeStartedServer(false, null, servesOurFixtures)).toEqual({ kind: "not-listening" });
	});
});
