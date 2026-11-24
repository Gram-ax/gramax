import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";

test("Biome rejects direct date formatters in UI while allowing DateUtils, types and other Intl APIs", () => {
	const directory = mkdtempSync(join(process.cwd(), "core/date-formatting-lint-"));
	const forbidden = join(directory, "forbidden.ts");
	const expressions = [
		"new Intl.DateTimeFormat()",
		"Intl.DateTimeFormat()",
		"Intl.DateTimeFormat",
		'new Intl["DateTimeFormat"]()',
		"new globalThis.Intl.DateTimeFormat()",
		'new globalThis.Intl["DateTimeFormat"]()',
		"new window.Intl.DateTimeFormat()",
		'new window.Intl["DateTimeFormat"]()',
		"new Date().toLocaleDateString()",
		'new Date()["toLocaleDateString"]()',
		"new Date()?.toLocaleDateString()",
		"new Date().toLocaleTimeString()",
		"new Date()?.toLocaleTimeString()",
		"new Date().toLocaleString()",
		"someDate.toLocaleDateString()",
		"someDate?.toLocaleTimeString()",
	];

	try {
		writeFileSync(
			forbidden,
			["const someDate = new Date();"]
				.concat(expressions.map((expression, index) => `export const value${index} = ${expression};`))
				.join("\n"),
		);
		writeFileSync(
			join(directory, "allowed.ts"),
			`
import DateUtils from "@core-ui/utils/dateUtils";
export const date = DateUtils.formatDate(new Date());
export const formatter = DateUtils.getDateFormatter();
export type Options = Intl.DateTimeFormatOptions;
export type Formatter = Intl.DateTimeFormat;
export const numbers = new Intl.NumberFormat();
export const relative = new Intl.RelativeTimeFormat();
export const count = (12345).toLocaleString();
export const searches: string = [1, 2].length.toLocaleString();
`,
		);
		writeFileSync(join(directory, "allowed.unit.test.ts"), "export const nativeFormatter = Intl.DateTimeFormat;");
		const result = spawnSync(
			"bun",
			[
				"x",
				"--no-install",
				"biome",
				"lint",
				"--reporter=json",
				directory,
				"core/ui-logic/utils/dateUtils.ts",
				"core/extensions/ai/logic/helpers/createNameForFile.ts",
				"core/extensions/healthcheck/logic/Healthcheck.ts",
				"core/extensions/markdown/elements/text/confluence/date.ts",
				"core/extensions/confluence/core/server/logic/HTMLElements/time.ts",
			],
			{ encoding: "utf8", timeout: 60_000 },
		);

		expect(result.error).toBeUndefined();
		expect(result.status).toBe(1);
		const report = JSON.parse(result.stdout);
		expect(report.diagnostics.filter(({ severity }) => severity === "error")).toEqual(
			expressions.map(() =>
				expect.objectContaining({
					category: "plugin",
					location: expect.objectContaining({ path: relative(process.cwd(), forbidden) }),
					message: expect.stringContaining("DateUtils.formatDate()"),
				}),
			),
		);
	} finally {
		rmSync(directory, { recursive: true, force: true });
	}
}, 60_000);
