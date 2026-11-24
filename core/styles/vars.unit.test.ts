import { readFileSync } from "fs";
import { resolve } from "path";

const varsCss = readFileSync(resolve(__dirname, "vars.css"), "utf8");
const uiKitCss = readFileSync(resolve(__dirname, "../ui-kit/index.css"), "utf8");

const style = document.createElement("style");
style.textContent = varsCss;

beforeAll(() => document.head.append(style));
afterAll(() => style.remove());

const zIndex = (name: string) => Number.parseInt(getComputedStyle(document.documentElement).getPropertyValue(name), 10);

describe("application layer order", () => {
	it("keeps macOS window dragging below header controls below floating panels below overlays", () => {
		expect(zIndex("--z-index-top-menu-dragable-area")).toBeLessThan(zIndex("--z-index-header-navigation"));
		expect(zIndex("--z-index-header-navigation")).toBeLessThan(zIndex("--z-index-floating-panel"));
		expect(zIndex("--z-index-floating-panel")).toBeLessThan(zIndex("--z-index-overlay"));
	});
});

describe("palette references", () => {
	// gh#1018: the dark theme pointed --color-article-text at an undefined variable, so the DB diagram's
	// relationship lines (stroke: var(--color-article-text)) fell back to stroke: none
	it("defines every custom property the palette refers to", () => {
		const declared = new Set([...`${varsCss}\n${uiKitCss}`.matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1]));
		const referenced = new Set([...varsCss.matchAll(/var\(\s*(--[\w-]+)/g)].map((m) => m[1]));

		expect([...referenced].filter((name) => !declared.has(name))).toEqual([]);
	});
});
