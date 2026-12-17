import { dirname, isAbsolute, relative, resolve, sep } from "node:path";
import ts from "typescript";

const root = resolve(import.meta.dir, "..");
const config = ts.readConfigFile(resolve(root, "tsconfig.json"), ts.sys.readFile);
if (config.error) throw new Error(ts.flattenDiagnosticMessageText(config.error.messageText, "\n"));
const aliases = (config.config.compilerOptions.paths ?? {}) as Record<string, string[]>;

const resolveImport = (file: string, specifier: string): string[] => {
	if (specifier.startsWith(".") || isAbsolute(specifier)) return [resolve(dirname(file), specifier)];
	const targets = Object.entries(aliases).flatMap(([alias, targets]) => {
		const star = alias.indexOf("*");
		if (star === -1) return alias === specifier ? targets.map((target) => resolve(root, target)) : [];
		const prefix = alias.slice(0, star);
		const suffix = alias.slice(star + 1);
		if (!specifier.startsWith(prefix) || !specifier.endsWith(suffix)) return [];
		const match = specifier.slice(prefix.length, specifier.length - suffix.length);
		return targets.map((target) => resolve(root, target.replace("*", match)));
	});
	return [...targets, resolve(root, config.config.compilerOptions.baseUrl ?? ".", specifier)];
};

const listed = Bun.spawnSync(
	["git", "ls-files", "--cached", "--others", "--exclude-standard", "-z", "--", "core", "services"],
	{
		cwd: root,
	},
);
if (listed.exitCode !== 0) {
	process.stderr.write(listed.stderr);
	process.exit(listed.exitCode);
}

const files = [...new Set(listed.stdout.toString().split("\0"))].filter((file) => /\.(?:[cm]?js|tsx?)$/.test(file));
let violations = 0;
let checkedFiles = 0;
for (const file of files) {
	const fullPath = resolve(root, file);
	if (!(await Bun.file(fullPath).exists())) continue;
	checkedFiles++;
	const sourceTree = file.startsWith("services/") ? "services" : "core";
	const forbiddenTree = sourceTree === "services" ? "core" : "services";
	const forbiddenRoot = resolve(root, forbiddenTree);
	const source = ts.createSourceFile(fullPath, await Bun.file(fullPath).text(), ts.ScriptTarget.Latest, true);
	const check = (specifier: ts.StringLiteralLike) => {
		const forbidden = resolveImport(fullPath, specifier.text).some(
			(target) => target === forbiddenRoot || target.startsWith(`${forbiddenRoot}${sep}`),
		);
		if (!forbidden) return;
		const { line } = source.getLineAndCharacterOfPosition(specifier.getStart(source));
		process.stderr.write(
			`${relative(root, fullPath)}:${line + 1}: ${sourceTree} must not import ${forbiddenTree}: ${specifier.text}\n`,
		);
		violations++;
	};
	const visit = (node: ts.Node) => {
		if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier) {
			if (ts.isStringLiteralLike(node.moduleSpecifier)) check(node.moduleSpecifier);
		} else if (ts.isImportEqualsDeclaration(node) && ts.isExternalModuleReference(node.moduleReference)) {
			if (node.moduleReference.expression && ts.isStringLiteralLike(node.moduleReference.expression))
				check(node.moduleReference.expression);
		} else if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument)) {
			if (ts.isStringLiteralLike(node.argument.literal)) check(node.argument.literal);
		} else if (
			ts.isCallExpression(node) &&
			(node.expression.kind === ts.SyntaxKind.ImportKeyword ||
				(ts.isIdentifier(node.expression) && node.expression.text === "require") ||
				(ts.isPropertyAccessExpression(node.expression) &&
					ts.isIdentifier(node.expression.expression) &&
					node.expression.expression.text === "require" &&
					node.expression.name.text === "resolve"))
		) {
			const argument = node.arguments[0];
			if (argument && ts.isStringLiteralLike(argument)) check(argument);
		}
		ts.forEachChild(node, visit);
	};
	visit(source);
}

if (violations) process.exit(1);
process.stdout.write(`Core/services import boundary: ${checkedFiles} source files checked.\n`);
