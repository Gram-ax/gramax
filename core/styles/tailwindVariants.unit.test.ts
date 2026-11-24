/** @jest-environment node */
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const root = resolve(__dirname, "../..");

/** Builds the utilities the project's own Tailwind config makes of the given classes. */
const compile = (classes: string[]): string => {
	const dir = mkdtempSync(join(tmpdir(), "gx-tailwind-"));
	try {
		writeFileSync(join(dir, "sample.html"), `<div class="${classes.join(" ")}"></div>`);
		writeFileSync(join(dir, "in.css"), "@tailwind utilities;\n");
		return execFileSync(
			join(root, "node_modules/.bin/tailwindcss"),
			["-c", join(root, "tailwind.config.js"), "--content", join(dir, "sample.html"), "-i", join(dir, "in.css")],
			{ cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] },
		);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
};

describe("Tailwind variants of the project config", () => {
	const css = compile(["max-sm:h-fit", "max-md:inset-0", "sm:p-1", "touch:min-h-11"]);

	test("compile max-* below a breakpoint", () => {
		expect(css).toContain("@media not all and (min-width: 640px)");
		expect(css).toContain(".max-sm\\:h-fit");
		expect(css).toContain(".max-md\\:inset-0");
	});

	test("compile breakpoints from the screens table", () => {
		expect(css).toContain(".sm\\:p-1");
	});

	test("compile touch: for coarse pointers", () => {
		expect(css).toMatch(/@media \(pointer: coarse\) \{\s*\.touch\\:min-h-11/);
	});
});
