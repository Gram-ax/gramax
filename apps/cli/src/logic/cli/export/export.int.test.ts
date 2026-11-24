/**
 * Smoke for `gramax-cli export`, run against the built CLI (`apps/cli/dist`): the unsupported elements it
 * lists before a docx or legacy-pdf export, and the file it writes after them.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const cliDir = resolve(__dirname, "../../../..");
const cli = join(cliDir, "dist", "index.js");
const sandbox = join(tmpdir(), `cli-export-${Date.now()}-${process.pid}`);
const catalog = join(sandbox, "docs");

beforeAll(() => {
	if (!existsSync(cli)) execFileSync("bun", ["run", "--cwd", cliDir, "build"], { stdio: "inherit" });
	mkdirSync(join(catalog, "guide"), { recursive: true });
	writeFileSync(join(catalog, ".doc-root.yaml"), "title: Docs\n");
	writeFileSync(join(catalog, "guide", "_index.md"), "---\ntitle: Guide\n---\n\n```mermaid\ngraph TD; A-->B\n```\n");
}, 600_000);

afterAll(() => rmSync(sandbox, { recursive: true, force: true }));

describe("gramax-cli export", () => {
	test.each([
		["docx", "docx"],
		["legacy-pdf", "pdf"],
	])(
		"lists the article whose Mermaid diagram goes out as its source, then writes the %s file",
		(format, extension) => {
			const output = join(sandbox, `export.${extension}`);
			const { stdout, status } = spawnSync(
				"node",
				[cli, "export", "-s", catalog, "-o", output, "-f", format, "-y"],
				{
					encoding: "utf8",
				},
			);

			expect(stdout).toContain(join(catalog, "guide", "_index.md"));
			expect(stdout).toContain("- The Mermaid diagram will not be drawn — its code goes into the file instead.");
			expect(status).toBe(0);
			expect(existsSync(output)).toBe(true);
		},
		120_000,
	);
});
