import PropertyColor from "@ext/properties/models/PropertyColor";
import { readFileSync } from "fs";
import { resolve } from "path";

const themes = readFileSync(resolve(__dirname, "themes.css"), "utf8");
const uiKit = readFileSync(resolve(__dirname, "../ui-kit/index.css"), "utf8");

const declarations = (css: string, selector: string): Record<string, string> => {
	const block = css.slice(css.indexOf(`${selector} {`)).match(/\{([^}]*)\}/)[1];
	return Object.fromEntries([...block.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map(([, name, value]) => [name, value]));
};

const substitute = (value: string, vars: Record<string, string>): string =>
	value.replace(/var\((--[\w-]+)\)/g, (_, name: string) => substitute(vars[name], vars));

const sharedBackgrounds = (vars: Record<string, string>) => {
	const colors = Object.values(PropertyColor);
	const background = (color: PropertyColor) => substitute(vars[`--color-property-bg-${color}`], vars);
	return colors.flatMap((a, i) =>
		colors.slice(i + 1).flatMap((b) => (background(a) === background(b) ? [[a, b]] : [])),
	);
};

describe("property colors", () => {
	it("give every color its own background in the light theme", () => {
		const vars = { ...declarations(uiKit, ":root"), ...declarations(themes, "[data-theme]") };

		expect(sharedBackgrounds(vars)).toEqual([]);
	});

	it("give every color its own background in the dark theme", () => {
		const vars = {
			...declarations(uiKit, ":root"),
			...declarations(uiKit, ".dark"),
			...declarations(themes, "[data-theme]"),
			...declarations(themes, '[data-theme="dark"]'),
		};

		expect(sharedBackgrounds(vars)).toEqual([]);
	});
});
