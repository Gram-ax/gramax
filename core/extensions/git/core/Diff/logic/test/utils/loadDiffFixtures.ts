import { existsSync, readdirSync, readFileSync } from "fs";
import { join } from "path";

export interface ExpectedChange {
	type: string;
	node: string;
	text: string;
	attrs?: Record<string, unknown>;
}

// `model`: the change list itself is wrong and the fixture unit test is expected to fail; `view`: only rendering is broken.
export interface KnownDefect {
	kind: "model" | "view";
	task: string;
	actual: string;
}

export interface DiffFixture {
	name: string;
	/** Parser snapshot generated from before.md / after.md and committed. */
	before: unknown;
	after: unknown;
	expected: ExpectedChange[];
	note?: string;
	known?: KnownDefect;
}

export interface ThreeWayExpected {
	note: string;
	merged: string[];
	conflicts: { base: string[]; mine: string[]; incoming: string[] }[];
	known?: KnownDefect;
}

export interface ThreeWayRound {
	name: string;
	mine: unknown;
	incoming: unknown;
	expected: ThreeWayExpected;
}

export interface ThreeWayDiffFixture {
	name: string;
	base: unknown;
	rounds: ThreeWayRound[];
}

const FIXTURES_DIR = join(__dirname, "..", "..", "..", "fixtures");

const situationDirs = () => readdirSync(FIXTURES_DIR, { withFileTypes: true }).filter((entry) => entry.isDirectory());

/** A situation with a `base.md` is a three-way merge, and its rounds live in subdirectories. */
export const isThreeWay = (name: string) => existsSync(join(FIXTURES_DIR, name, "base.md"));

const loadDiffFixtures = (): DiffFixture[] =>
	situationDirs()
		.filter((entry) => !isThreeWay(entry.name))
		.map((entry) => {
			const dir = join(FIXTURES_DIR, entry.name);
			const trees = JSON.parse(readFileSync(join(dir, "trees.json"), "utf8"));
			const changes = JSON.parse(readFileSync(join(dir, "changes.json"), "utf8"));

			return {
				name: entry.name,
				before: trees.before,
				after: trees.after,
				expected: changes.expected,
				note: changes.note,
				known: changes.known,
			};
		});

export const loadThreeWayFixtures = (): ThreeWayDiffFixture[] =>
	situationDirs()
		.filter((entry) => isThreeWay(entry.name))
		.map((entry) => {
			const dir = join(FIXTURES_DIR, entry.name);
			const rounds = readdirSync(dir, { withFileTypes: true })
				.filter((round) => round.isDirectory())
				.sort((left, right) => left.name.localeCompare(right.name))
				.map((round) => {
					const roundDir = join(dir, round.name);
					const trees = JSON.parse(readFileSync(join(roundDir, "trees.json"), "utf8"));
					return {
						expected: JSON.parse(readFileSync(join(roundDir, "merge.json"), "utf8")) as ThreeWayExpected,
						incoming: trees.incoming,
						mine: trees.mine,
						name: round.name,
					};
				});

			return {
				base: JSON.parse(readFileSync(join(dir, "trees.json"), "utf8")).base,
				name: entry.name,
				rounds,
			};
		});

export default loadDiffFixtures;
