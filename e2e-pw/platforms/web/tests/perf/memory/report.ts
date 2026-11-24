import type { TestInfo } from "@playwright/test";
import { mkdirSync, writeFileSync } from "fs";
import { join } from "path";
import type { MemorySnapshot } from "./probe";

export type TypingStats = { chars: number; ms: number; events: number; p95: number; max: number };

export type ProfileReport = {
	profile: string;
	files: number;
	catalogMB: number;
	snapshots: MemorySnapshot[];
	typing: Record<string, TypingStats>;
};

/** Contexts that get a column of their own; anything else is summed into `other`. */
const CONTEXTS = ["page", "wasm", "search", "resource-parse"];

const cell = (value: number | undefined) => (value === undefined ? "—" : String(value));

export const snapshotTable = (snapshots: MemorySnapshot[]): string => {
	const head = [
		"step",
		"renderer RSS",
		"page heap",
		"page heap after GC",
		"wasm Memory",
		"UASM total",
		...CONTEXTS.map((c) => `UASM ${c}`),
		"UASM other",
		"DOM nodes",
		"listeners",
		"workers",
	];
	const rows = snapshots.map((s) => {
		const other = Object.entries(s.uasmByContext)
			.filter(([name]) => !CONTEXTS.includes(name))
			.reduce((sum, [, v]) => sum + v, 0);
		return [
			s.step,
			cell(s.rendererMB),
			cell(s.pageHeapMB),
			cell(s.pageHeapRetainedMB),
			cell(s.wasmMemoryMB),
			cell(s.uasmMB),
			...CONTEXTS.map((c) => cell(s.uasmByContext[c])),
			cell(Math.round(other * 10) / 10),
			cell(s.domNodes),
			cell(s.jsEventListeners),
			cell(s.workers.length),
		];
	});
	return [head, head.map(() => "---"), ...rows].map((r) => `| ${r.join(" | ")} |`).join("\n");
};

export const typingTable = (typing: Record<string, TypingStats>): string => {
	const head = ["where", "chars", "ms per char", "slow events (≥16 ms)", "p95 ms", "max ms"];
	const rows = Object.entries(typing).map(([where, t]) => [
		where,
		t.chars,
		Math.round((t.ms / t.chars) * 10) / 10,
		t.events,
		t.p95,
		t.max,
	]);
	return [head, head.map(() => "---"), ...rows].map((r) => `| ${r.join(" | ")} |`).join("\n");
};

export const profileMarkdown = (report: ProfileReport): string =>
	[
		`## Catalog ${report.profile}: ${report.files} files, ${report.catalogMB} MB`,
		"",
		"All figures in MB unless named otherwise.",
		"",
		snapshotTable(report.snapshots),
		"",
		"### Typing",
		"",
		typingTable(report.typing),
		"",
		"### Contexts by UASM, last step",
		"",
		"```json",
		JSON.stringify(report.snapshots.at(-1)?.uasmByContext ?? {}, null, 2),
		"```",
		"",
	].join("\n");

/**
 * The table a person reads, as an attachment of the test and as a file next to the report.
 *
 * The file is what survives a `--reporter=line` run, which prints no attachments at all.
 */
export const attachReport = async (testInfo: TestInfo, name: string, markdown: string, data: unknown) => {
	await testInfo.attach(`${name}.md`, { body: markdown, contentType: "text/markdown" });
	await testInfo.attach(`${name}.json`, { body: JSON.stringify(data, null, 2), contentType: "application/json" });

	const dir = join(testInfo.project.outputDir, "memory");
	mkdirSync(dir, { recursive: true });
	writeFileSync(join(dir, `${name}.md`), markdown);
	writeFileSync(join(dir, `${name}.json`), JSON.stringify(data, null, 2));
};
