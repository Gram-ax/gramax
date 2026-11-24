import { readdirSync, readFileSync } from "fs";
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

const FIXTURES_DIR = join(__dirname, "..", "..", "..", "fixtures");

const loadDiffFixtures = (): DiffFixture[] =>
	readdirSync(FIXTURES_DIR, { withFileTypes: true })
		.filter((entry) => entry.isDirectory())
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

export default loadDiffFixtures;
