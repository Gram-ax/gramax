import path from "node:path";
import fs from "fs";

const SHADOWED_DYNAMIC_CJS_IMPORT =
	/(?<![.\w$])(import\(\s*(?:"[^"\r\n]*"|'[^'\r\n]*')\s*\)\.then\()(\(?)([A-Za-z_$][\w$]*)(\)?\s*=>\s*)\3(\()\3(\.default(?:\s*,\s*[^)\r\n]+)?\)\))/g;

const replacementParam = (name: string): string => {
	const first = name[0] === "$" ? "_" : "$";
	return `${first}${"_".repeat(name.length - 1)}`;
};

// Bun.build emits `import("./chunk.js").then((m)=>__toESM(m.default))` with a hardcoded `m` parameter; when
// identifier minification assigns `m` to `__toESM`, the parameter shadows it and throws `TypeError: m is not a function`.
// Renaming the parameter to a same-length identifier preserves source-map column offsets without touching `.map` files.
export function fixShadowedDynamicImports(dir: string): void {
	const walk = (d: string): string[] =>
		fs
			.readdirSync(d, { withFileTypes: true })
			.flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));

	for (const file of walk(dir)) {
		if (!file.endsWith(".js")) continue;

		const src = fs.readFileSync(file, "utf8");
		const fixed = src.replace(
			SHADOWED_DYNAMIC_CJS_IMPORT,
			(
				match,
				prefix: string,
				openParen: string,
				param: string,
				arrow: string,
				openCall: string,
				suffix: string,
			) => {
				if (Boolean(openParen) !== arrow.startsWith(")")) return match;
				const safe = replacementParam(param);
				return `${prefix}${openParen}${safe}${arrow}${param}${openCall}${safe}${suffix}`;
			},
		);

		if (fixed !== src) fs.writeFileSync(file, fixed, "utf8");
	}
}
