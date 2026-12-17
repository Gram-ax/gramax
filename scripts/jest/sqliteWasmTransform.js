const babelJest = require("babel-jest").default;

const transformer = babelJest.createTransformer();

// The Node build of sqlite-wasm is ESM that declares its own `require`; jest runs modules as CommonJS through Babel,
// which has no `import.meta` and renames that `require`, so the dynamic import it turns into would call it unset.
const toCommonJsSource = (source) =>
	`const importMetaUrl = require("url").pathToFileURL(__filename).href;
const jestRequire = require;
${source
	.replaceAll("import.meta.url", "importMetaUrl")
	.replaceAll('await import("node:module")', "{ createRequire: () => jestRequire }")}`;

module.exports = {
	...transformer,
	process: (source, filename, options) => transformer.process(toCommonJsSource(source), filename, options),
	getCacheKey: (source, filename, options) => `sqlite-wasm-${transformer.getCacheKey(source, filename, options)}`,
};
