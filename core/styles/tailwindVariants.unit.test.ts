/** @jest-environment node */
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { breakpoints } from "@core-ui/constants/breakpoints";
import postcss from "postcss";

const root = resolve(__dirname, "../..");

/** Builds the project's stylesheet with the given classes as its only extra source. */
const compile = (classes: string[]): string => {
	const dir = mkdtempSync(join(tmpdir(), "gx-tailwind-"));
	try {
		writeFileSync(join(dir, "sample.html"), `<div class="${classes.join(" ")}"></div>`);
		writeFileSync(
			join(dir, "in.css"),
			`@import "${join(root, "core/ui-kit/index.css")}";\n@source "${join(dir, "sample.html")}";\n`,
		);
		return execFileSync(join(root, "node_modules/.bin/tailwindcss"), ["-i", join(dir, "in.css")], {
			cwd: root,
			encoding: "utf8",
			stdio: ["ignore", "pipe", "ignore"],
		});
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
};

/** The media query that wraps the rule for the given selector. */
const mediaOf = (css: string, selector: string): string => {
	let media: string;
	postcss.parse(css).walkRules((rule) => {
		if (rule.selector === selector && rule.parent?.type === "atrule")
			media = (rule.parent as postcss.AtRule).params;
	});
	return media;
};

describe("Tailwind variants of the project config", () => {
	const css = compile([
		"max-sm:h-fit",
		"max-md:inset-0",
		"sm:p-1",
		"touch:min-h-11",
		"settings-content",
		"settings-wide:flex-row",
	]);

	test("compile max-* below a breakpoint", () => {
		expect(mediaOf(css, ".max-sm\\:h-fit")).toBe(`(width < ${breakpoints.sm}px)`);
		expect(mediaOf(css, ".max-md\\:inset-0")).toBe(`(width < ${breakpoints.md}px)`);
	});

	test("compile breakpoints from the screens table", () => {
		expect(mediaOf(css, ".sm\\:p-1")).toBe(`(width >= ${breakpoints.sm}px)`);
	});

	test("compile touch: for coarse pointers", () => {
		expect(mediaOf(css, ".touch\\:min-h-11")).toBe("(pointer: coarse)");
	});

	test("compile settings-wide: inside the settings-content container", () => {
		expect(mediaOf(css, ".settings-wide\\:flex-row")).toBe("settings-content (min-width: 560px)");
	});
});
