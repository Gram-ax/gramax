import { fixtureParserContext, withoutContextAttrs } from "@ext/git/core/Diff/logic/test/utils/fixtureParserContext";
import { isThreeWay } from "@ext/git/core/Diff/logic/test/utils/loadDiffFixtures";
import Parser from "@ext/markdown/core/Parser/Parser";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "fs";
import { join } from "path";

const FIXTURES_DIR = join(__dirname, "..", "..", "..", "fixtures");

export interface GenerationResult {
	written: string[];
	failed: { name: string; error: string }[];
}

export const FIXTURES_WITH_MARKDOWN = readdirSync(FIXTURES_DIR, { withFileTypes: true })
	.filter((entry) => entry.isDirectory())
	.map((entry) => entry.name)
	.filter(
		(name) => existsSync(join(FIXTURES_DIR, name, "before.md")) && existsSync(join(FIXTURES_DIR, name, "after.md")),
	)
	.sort();

export const parseFixtureTrees = async (name: string, parser: Parser) => {
	const dir = join(FIXTURES_DIR, name);
	const context = fixtureParserContext(dir, parser);
	return {
		before: withoutContextAttrs(await parser.editParse(readFileSync(join(dir, "before.md"), "utf8"), context)),
		after: withoutContextAttrs(await parser.editParse(readFileSync(join(dir, "after.md"), "utf8"), context)),
	};
};

export const FIXTURES_WITH_BASE = readdirSync(FIXTURES_DIR, { withFileTypes: true })
	.filter((entry) => entry.isDirectory())
	.map((entry) => entry.name)
	.filter(isThreeWay)
	.sort();

/** A three-way situation keeps the base beside the rounds, and every round its own two sides. */
const generateThreeWay = async (name: string, parser: Parser) => {
	const dir = join(FIXTURES_DIR, name);
	const context = fixtureParserContext(dir, parser);
	const parse = async (file: string) =>
		withoutContextAttrs(await parser.editParse(readFileSync(file, "utf8"), context));

	writeFileSync(join(dir, "trees.json"), `${JSON.stringify({ base: await parse(join(dir, "base.md")) }, null, 2)}\n`);

	for (const round of readdirSync(dir, { withFileTypes: true })) {
		if (!round.isDirectory()) continue;
		const roundDir = join(dir, round.name);
		const trees = {
			incoming: await parse(join(roundDir, "incoming.md")),
			mine: await parse(join(roundDir, "mine.md")),
		};
		writeFileSync(join(roundDir, "trees.json"), `${JSON.stringify(trees, null, 2)}\n`);
	}
};

export const committedTrees = (name: string) =>
	JSON.parse(readFileSync(join(FIXTURES_DIR, name, "trees.json"), "utf8"));

// The parser only boots inside jest (outside it pulls the frontend resolver),
// so generation must live here, not in a standalone script.
const generateDiffFixtures = async (): Promise<GenerationResult> => {
	const parser = new Parser();
	const written: string[] = [];
	const failed: GenerationResult["failed"] = [];

	for (const name of FIXTURES_WITH_MARKDOWN) {
		try {
			const trees = await parseFixtureTrees(name, parser);
			writeFileSync(join(FIXTURES_DIR, name, "trees.json"), `${JSON.stringify(trees, null, 2)}\n`);
			written.push(name);
		} catch (error) {
			const cause = (error as { cause?: Error }).cause ?? error;
			failed.push({ name, error: String((cause as Error)?.message ?? cause) });
		}
	}

	for (const name of FIXTURES_WITH_BASE) {
		try {
			await generateThreeWay(name, parser);
			written.push(name);
		} catch (error) {
			const cause = (error as { cause?: Error }).cause ?? error;
			failed.push({ name, error: String((cause as Error)?.message ?? cause) });
		}
	}

	return { written, failed };
};

export default generateDiffFixtures;
