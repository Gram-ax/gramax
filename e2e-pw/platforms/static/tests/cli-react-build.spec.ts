/**
 * Vite leaves `process.env.NODE_ENV` alone in a server build, so unless the build sets it the CLI picks the development
 * React on the machine of whoever runs it. That React is slower and writes a warning with a whole component stack for
 * each `useLayoutEffect` of each page. Nobody sees them: the CLI turns the console off while it renders.
 */
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";

const CLI_DIST = resolve(dirname(fileURLToPath(import.meta.url)), "../../../../apps/cli/dist");

test.describe("CLI server bundle", () => {
	test("carries production React", () => {
		const assets = readdirSync(join(CLI_DIST, "assets"))
			.filter((name) => name.endsWith(".js"))
			.map((name) => join("assets", name));
		const chunks = ["index.js", ...assets].map((name) => ({
			name,
			code: readFileSync(join(CLI_DIST, name), "utf8"),
		}));

		expect(
			chunks.some(({ code }) => code.includes("renderToString")),
			"the server bundle contains the renderer",
		).toBe(true);
		expect(
			chunks
				.filter(
					({ code }) =>
						code.includes("ReactDebugCurrentFrame") || code.includes("does nothing on the server"),
				)
				.map(({ name }) => name),
		).toEqual([]);
	});
});
