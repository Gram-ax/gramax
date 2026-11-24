import * as yaml from "js-yaml";
import type { AliasEntry } from "./AliasIndex";

const scalar = (value: unknown): string => {
	return yaml.dump(value, { quotingType: '"', flowLevel: 0, lineWidth: -1 }).trimEnd();
};

// One alias, one line: `- { path: guide/install, moved: "2026-07-13T14:25:03Z" }`. A move adds a
// single line to the diff, and two branches that each add an alias touch separate lines instead of
// interleaving `path`/`moved` pairs. js-yaml has no per-key flow style, so the list is written here.
export const serializeAliases = (aliases: AliasEntry[]): string => {
	const lines = aliases.map((entry) => {
		if (!entry || typeof entry !== "object") return `  - ${scalar(entry)}`;
		const fields = Object.entries(entry).map(([key, value]) => `${scalar(key)}: ${scalar(value)}`);
		return `  - { ${fields.join(", ")} }`;
	});
	return `aliases:\n${lines.join("\n")}\n`;
};
