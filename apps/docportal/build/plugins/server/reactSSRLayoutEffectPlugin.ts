import type { BunPlugin } from "bun";
import * as Bun from "bun";

const REACT_BUILD = /[\\/]react[\\/]cjs[\\/]react\.(development|production\.min)\.js$/;

/**
 * Effects do not run on the server, so there `useLayoutEffect` and `useEffect` do the same: nothing. Only the first
 * also has the development React write a warning with the whole component stack, on every render. The swap is made in
 * React itself because most of the callers are libraries: `ics-ui-kit` alone calls it five times per page.
 */
export function reactSSRLayoutEffectPlugin(): BunPlugin {
	return {
		name: "react-ssr-layout-effect",
		setup(build) {
			build.onLoad({ filter: REACT_BUILD }, async (args) => ({
				contents: `${await Bun.file(args.path).text()}\nexports.useLayoutEffect = exports.useEffect;\n`,
				loader: "js",
			}));
		},
	};
}
