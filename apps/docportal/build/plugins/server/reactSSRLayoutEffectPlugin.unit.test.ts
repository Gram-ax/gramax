import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { OnLoadCallback, PluginConstraints } from "bun";
import { reactSSRLayoutEffectPlugin } from "./reactSSRLayoutEffectPlugin";

jest.mock(
	"bun",
	() => ({
		file: (filePath: string) => ({ text: () => require("node:fs").promises.readFile(filePath, "utf8") }),
	}),
	{ virtual: true },
);

const setUpPlugin = () => {
	let filter = /$^/;
	let load: ((args: { path: string }) => Promise<{ contents: string }>) | undefined;
	reactSSRLayoutEffectPlugin().setup({
		onLoad: (options: PluginConstraints, callback: OnLoadCallback) => {
			filter = options.filter;
			load = callback as typeof load;
		},
	} as never);
	return { filter, load };
};

describe("React on the server", () => {
	test.each([
		"/repo/node_modules/react/cjs/react.development.js",
		"/repo/node_modules/react/cjs/react.production.min.js",
		"/repo/node_modules/ics-ui-kit/node_modules/react/cjs/react.development.js",
	])("swaps useLayoutEffect in %s", (file) => {
		expect(setUpPlugin().filter.test(file)).toBe(true);
	});

	test.each([
		"/repo/node_modules/react/index.js",
		"/repo/node_modules/react/cjs/react-jsx-runtime.development.js",
		"/repo/node_modules/react-dom/cjs/react-dom-server-legacy.node.development.js",
		"/repo/node_modules/preact/cjs/react.development.js",
		"/repo/core/components/react/cjs/widget.ts",
	])("leaves %s alone", (file) => {
		expect(setUpPlugin().filter.test(file)).toBe(false);
	});

	test("useLayoutEffect of the loaded module is its useEffect", async () => {
		const directory = await mkdtemp(path.join(tmpdir(), "react-ssr-layout-effect-"));
		const file = path.join(directory, "react/cjs/react.development.js");
		await mkdir(path.dirname(file), { recursive: true });
		await writeFile(
			file,
			"exports.useEffect = () => 'effect';\nexports.useLayoutEffect = () => 'layout effect';\n",
		);

		try {
			const loaded = await setUpPlugin().load?.({ path: file });
			const react: Record<string, () => string> = {};
			new Function("exports", loaded?.contents ?? "")(react);

			expect(react.useLayoutEffect()).toBe("effect");
		} finally {
			await rm(directory, { recursive: true });
		}
	});
});
